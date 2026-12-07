import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { AttachmentList, FileUploader } from '../core/components/Attachments.jsx';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { Tabs } from '../proj/parts.jsx';
import { PRIORITY_TONE, RESPONSE_TYPES, RFI_PRIORITIES, RFI_TONE, eg, fetchEnggFile, rf } from './api.js';
import { checkRfi, checkRfiAnswer } from './checks.js';
import { useSearch } from './parts.jsx';
import { AsOf, FormSummary, ReasonPanel, useAct, useAddressTab, whenIST } from '../bd/cls.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import './engg-cls.css';

// RFI (part 11.02): the question with its links, the routing timeline, the response and the impact; the ball in court says who has to act next.
// P342: read in India time with Refresh; the tab in the address (a reload, a shared link and Back return to it); sending, asking to close and deleting asked first with the RFI; sending back for rework,
// withdrawing, cancelling and amending ask why on the page (a dismissed browser prompt sent nothing and said nothing), amending opening the new RFI; the question checked before Save (a subject of 3 to 200,
// a question of at least 10, a date) and the response checked before it is recorded (its text, the cost in rupees, whole days), each in a summary linked to the field with the values kept (Save answer was
// greyed out without saying why), what the server refuses said in the same summary; a change by another person refused and not overwritten; the routing in India time; the cost in Indian grouping; print
// saying what went wrong; one action at a time, each saying it is working; 44 px targets. Who acts, the ball in court and the verification stay the server's (`can`).
const mineOf = (t, f) => ({ form: t('cls.fixFirst'), fields: Object.fromEntries(Object.entries(f).map(([k, v]) => [k, t(`check.${v}`)])) });
const amount = (n) => Number(n ?? 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const TABS = ['question', 'routing', 'response', 'files'];
const EDIT = { subject: 'rfi-f-subject', question: 'rfi-f-question', priority: 'rfi-f-priority', requiredBy: 'rfi-f-requiredBy' };
const ANS = { responseType: 'ans-type', text: 'ans-text', costImpact: 'ans-cost', timeImpactDays: 'ans-days', drawingRevisionId: 'ans-revision', instructionRef: 'ans-instruction', variationRef: 'ans-variation' };
export default function RfiPage() {
  const t = useT('engg');
  const id = Number(useSearch().get('id')) || null;
  const q = useQuery({ queryKey: ['engg', 'rfi', id], queryFn: () => rf.rfi(id), enabled: Boolean(id), retry: false });
  const [tab0, setTab] = useAddressTab('question'); const tab = TABS.includes(tab0) ? tab0 : 'question';
  const act = useAct('engg'); const { error, note, busy } = act;
  const [at, setAt] = useState(null); const [edit, setEdit] = useState(null); const [uploaded, setUploaded] = useState(0);
  const [ans, setAns] = useState({ responseType: 'CLARIFICATION', text: '', costImpact: '0', timeImpactDays: '0', drawingRevisionId: '', instructionRef: '', variationRef: '' });
  usePageTitle(q.data ? `${q.data.rfiNo} ${q.data.subject}` : t('rfi.title'));
  const dq = useQuery({ queryKey: ['engg', 'rfi-drawing', q.data?.drawingId], queryFn: () => eg.drawing(q.data.drawingId), enabled: Boolean(q.data?.drawingId), retry: false });
  if (!id) return <section aria-labelledby="rfi-h" data-testid="rfi-none" className="hr-cls bd-pages"><PageHeader id="rfi-h" title={t('rfi.title')} subtitle={<>{t('rfi.noId')} <Link to="/engg/rfis">{t('nav.rfis')}</Link></>} /></section>;
  if (q.error?.status === 403) return <NoPermission what={t('nav.rfis')} permission="engg.rfi.view" />;
  if (q.isPending) return <Skeleton label={t('rfi.title')} rows={5} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const r = q.data; const c = r.can;
  const w = (key, text) => (busy === key ? t('cls.working') : text);
  const run = (key, fn, done, where = null) => { setAt(where); return act.run(key, fn, done); };
  const label = { subject: t('rfi.subject'), question: t('rfi.question'), priority: t('rfi.priority'), requiredBy: t('rfi.requiredBy'), responseType: t('rfi.responseType'), text: t('rfi.answer'), costImpact: t('rfi.costImpactRs'), timeImpactDays: t('rfi.timeImpact'), drawingRevisionId: t('rfi.responseRevision'), instructionRef: t('rfi.instruction'), variationRef: t('rfi.variation') };
  const items = (map, first) => Object.entries(error?.fields ?? {}).map(([k, m]) => [map[k.split('.')[0]] ?? first, label[k.split('.')[0]] ?? k, m]);
  const revisions = dq.data?.revisions ?? [];
  const respond = async (e) => {
    e.preventDefault(); setAt('ans');
    const bad = checkRfiAnswer(ans); if (Object.keys(bad).length) { act.setError(mineOf(t, bad)); return; }
    await run('ans', () => rf.act(r.id, 'respond', { responseType: ans.responseType, text: ans.text.trim(), costImpact: String(ans.costImpact).trim() || '0', timeImpactDays: Number(ans.timeImpactDays) || 0, drawingRevisionId: ans.drawingRevisionId ? Number(ans.drawingRevisionId) : null, instructionRef: ans.instructionRef.trim() || null, variationRef: ans.variationRef.trim() || null }), t('rfi.answered'), 'ans');
  };
  const save = async (e) => {
    e.preventDefault(); setAt('edit');
    const bad = checkRfi(edit, false); if (Object.keys(bad).length) { act.setError(mineOf(t, bad)); return; }
    if (await run('save', () => rf.update(r.id, { subject: edit.subject.trim(), question: edit.question.trim(), priority: edit.priority, requiredBy: edit.requiredBy, rowVersion: r.rowVersion }), t('dwg.saved'), 'edit')) setEdit(null);
  };
  const asked = { rework: [t('rfi.rework'), t('rfi.reworked')], withdraw: [t('act.withdraw'), t('rev.withdrawn')], cancel: [t('act.cancel'), t('rfi.cancelled')], amend: [t('act.amend'), null] }[act.asking];
  const askSend = async (reason) => {
    const x = await act.run(act.asking, () => rf.act(r.id, act.asking, { reason }), asked[1], act.setAskError);
    if (x && act.asking === 'amend' && x.id) navigateTo(`/engg/rfi?id=${x.id}`, { force: true });
    return Boolean(x);
  };
  const why = (k) => { setAt(null); act.reason(k); };
  return (
    <section aria-labelledby="rfi-h" data-testid="rfi" data-status={r.status} data-ball={r.ballInCourt} className="hr-cls bd-pages" aria-busy={Boolean(busy)}>
      <header>
        <PageHeader id="rfi-h" title={<>{r.rfiNo} · {r.subject} <StatusBadge status={RFI_TONE[r.status]} label={t(`rfis.${r.status}`)} /></>} subtitle={<>{r.projectCode} · {t(`disc.${r.discipline}`)} · <StatusBadge status={PRIORITY_TONE[r.priority]} label={t(`prio.${r.priority}`)} /> · {t('rfi.requiredBy')} {r.requiredBy}{r.overdue ? ` · ${t('dwg.overdue')}` : ''}</>} />
        <AsOf query={q} t={t} testid="rfi-asof" />
        <p data-testid="rfi-ball">{t('rfi.ball')}: <strong>{t(`ball.${r.ballInCourt}`)}</strong> · {t('rfi.age', { days: r.ageDays })}{r.slaDue ? ` · ${t('rfi.sla', { due: r.slaDue })}` : ''}{r.slaBreached ? ` · ${t('rfi.slaBreached')}` : ''}{r.criticalOpen ? ` · ${t('rfi.onCritical')}` : ''}{r.hold ? ` · ${t('rfi.holds')}` : ''}</p>
        {at === null && <FormSummary title={error?.form ?? ''} items={[]} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="rfi-error" />}
        {note && <p className="mdm-banner" role="status" data-testid="rfi-note">{note}</p>}
        <div className="actions-row no-print">
          {c.edit && <button type="button" className="btn" disabled={Boolean(busy)} aria-expanded={Boolean(edit)} onClick={() => { setAt('edit'); act.setError(null); setEdit(edit ? null : { subject: r.subject, question: r.question, priority: r.priority, requiredBy: r.requiredBy }); }} data-testid="rfi-edit">{t('act.edit')}</button>}
          {c.submit && <button type="button" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'submit'} onClick={() => { if (act.ask(t('rfi.sendAsk', { no: r.rfiNo, subject: r.subject }))) run('submit', () => rf.act(r.id, 'submit'), t('rfi.sent')); }} data-testid="rfi-submit">{w('submit', t('rfi.send'))}</button>}
          {c.requestClose && <button type="button" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'close'} onClick={() => { if (act.ask(t('rfi.closeAsk', { no: r.rfiNo }))) run('close', () => rf.act(r.id, 'close', {}), t('rfi.closeSent')); }} data-testid="rfi-close">{w('close', t('rfi.requestClose'))}</button>}
          {c.rework && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => why('rework')} data-testid="rfi-rework">{t('rfi.rework')}</button>}
          {c.withdraw && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => why('withdraw')} data-testid="rfi-withdraw">{t('act.withdraw')}</button>}
          {c.cancel && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => why('cancel')} data-testid="rfi-cancel">{t('act.cancel')}</button>}
          {c.amend && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => why('amend')} data-testid="rfi-amend">{t('act.amend')}</button>}
          {c.delete && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'delete'} onClick={async () => { if (act.ask(t('rfi.deleteAsk', { no: r.rfiNo, subject: r.subject })) && await run('delete', () => rf.remove(r.id), null)) navigateTo('/engg/rfis', { force: true }); }} data-testid="rfi-delete">{w('delete', t('act.delete'))}</button>}
          {c.print && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'print'} onClick={() => run('print', () => fetchEnggFile(`/rfis/${r.id}/print`, { open: true, name: `${r.rfiNo}.html`, t }), null)} data-testid="rfi-print">{w('print', t('act.print'))}</button>}
          {(r.issueWorkflowId || r.closeWorkflowId) && <span className="hr-links"><Link to={`/workflow/instance?id=${r.closeWorkflowId ?? r.issueWorkflowId}`}>{t('rev.approval')}</Link></span>}
        </div>
        {asked && <ReasonPanel title={`${asked[0]}: ${r.rfiNo}`} label={t('f.reason')} short={t('check.reason5')} go={asked[0]} working={t('cls.working')} close={t('act.close')} busy={Boolean(busy)} error={act.askError?.form}
          onSend={askSend} onClose={act.stop} testid="rfi-reason" />}
      </header>
      {edit && (
        <form className="mdm-panel" aria-label={t('act.edit')} data-testid="rfi-edit-form" onSubmit={save} noValidate>
          {at === 'edit' && <FormSummary title={error?.form ?? ''} items={items(EDIT, 'rfi-f-subject')} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="rfi-edit-error" />}
          <div className="form-grid">
            <Field label={t('rfi.subject')} name="subject"><input id="rfi-f-subject" value={edit.subject} onChange={(e) => setEdit({ ...edit, subject: e.target.value })} required maxLength={200} data-testid="rfi-f-subject" /></Field>
            <Field label={t('rfi.question')} name="question"><textarea id="rfi-f-question" value={edit.question} onChange={(e) => setEdit({ ...edit, question: e.target.value })} rows={4} required maxLength={4000} data-testid="rfi-f-question" /></Field>
            <Field label={t('rfi.priority')} name="priority"><select id="rfi-f-priority" value={edit.priority} onChange={(e) => setEdit({ ...edit, priority: e.target.value })}>{RFI_PRIORITIES.map((k) => <option key={k} value={k}>{t(`prio.${k}`)}</option>)}</select></Field>
            <Field label={t('rfi.requiredBy')} name="requiredBy"><input id="rfi-f-requiredBy" type="date" required value={edit.requiredBy} onChange={(e) => setEdit({ ...edit, requiredBy: e.target.value })} data-testid="rfi-f-requiredBy" /></Field>
          </div>
          <div className="actions"><button type="button" className="btn" onClick={() => { setEdit(null); act.setError(null); }}>{t('act.close')}</button><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'save'} data-testid="rfi-save">{w('save', t('act.save'))}</button></div>
        </form>
      )}
      <Tabs tabs={TABS} active={tab} onChange={setTab} label={t('rfi.title')} labelOf={(k) => t(`rfit.${k}`)} />
      {tab === 'question' && (
        <div className="mdm-panel" data-testid="rfi-question"><h2>{t('rfi.question')}</h2><p className="eg-pre">{r.question}</p>
          <dl className="eg-dl">
            <div><dt>{t('rfi.proposed')}</dt><dd>{r.proposedSolution || '—'}</dd></div>
            <div><dt>{t('rfi.drawing')}</dt><dd>{r.drawingId ? <Link to={`/engg/drawing?id=${r.drawingId}`}>{r.drawingNo}{r.drawingRevision ? ` rev ${r.drawingRevision}` : ''}</Link> : '—'}</dd></div>
            <div><dt>{t('f.activity')}</dt><dd>{r.activityRef || '—'}</dd></div><div><dt>{t('rfi.spec')}</dt><dd>{r.specRef || '—'}</dd></div><div><dt>{t('rfi.consultant')}</dt><dd>{r.consultant || '—'}</dd></div>
          </dl></div>
      )}
      {tab === 'routing' && (
        <div className="mdm-panel" data-testid="rfi-routing"><h2>{t('rfit.routing')}</h2>
          <ol className="mdm-list">{r.routing.map((x) => <li key={x.seq}><span className="muted small">{whenIST(x.at)}</span> · {x.by ?? '—'} · {t(`rte.${x.event}`)} → {t(`ball.${x.to}`)}{x.note ? ` — ${x.note}` : ''}</li>)}</ol></div>
      )}
      {tab === 'response' && (
        <div data-testid="rfi-response">
          <div className="mdm-panel"><h2>{t('rfit.response')}</h2>
            {r.responseType ? (
              <dl className="eg-dl" data-testid="rfi-answer">
                <div><dt>{t('rfi.responseType')}</dt><dd>{t(`rtype.${r.responseType}`)}</dd></div><div><dt>{t('rfi.answer')}</dt><dd className="eg-pre">{r.responseText}</dd></div>
                <div><dt>{t('rfi.respondedBy')}</dt><dd>{r.respondedBy} · {r.respondedOn}</dd></div>
                <div><dt>{t('rfi.instruction')}</dt><dd>{r.instructionRef || '—'}</dd></div><div><dt>{t('rfi.responseRevision')}</dt><dd>{r.responseRevision || '—'}</dd></div>
                <div><dt>{t('rfi.costImpact')}</dt><dd data-testid="rfi-cost">₹ {amount(r.costImpact)}</dd></div><div><dt>{t('rfi.timeImpact')}</dt><dd data-testid="rfi-time">{r.timeImpactDays}</dd></div>
                <div><dt>{t('rfi.variation')}</dt><dd>{r.variationRef || '—'}</dd></div>
                {r.verifiedBy && <div><dt>{t('rfi.verifiedBy')}</dt><dd data-testid="rfi-verified">{r.verifiedBy} · {r.verifiedOn}</dd></div>}
                {r.delayDraft && <div><dt>{t('rfi.delayDraft')}</dt><dd data-testid="rfi-delay">{t('rfi.delayLine', { days: r.delayDraft.days })}</dd></div>}</dl>
            ) : <p className="muted">{t('rfi.noAnswer')}</p>}</div>
          {c.respond && (
            <form className="mdm-panel" aria-label={t('rfi.recordAnswer')} data-testid="rfi-answer-form" onSubmit={respond} noValidate>
              <h2>{t('rfi.recordAnswer')}</h2>
              {at === 'ans' && <FormSummary title={error?.form ?? ''} items={items(ANS, 'ans-text')} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="rfi-ans-error" />}
              <div className="form-grid">
                <Field label={t('rfi.responseType')} name="responseType"><select id="ans-type" value={ans.responseType} onChange={(e) => setAns({ ...ans, responseType: e.target.value })} data-testid="ans-type">{RESPONSE_TYPES.map((k) => <option key={k} value={k}>{t(`rtype.${k}`)}</option>)}</select></Field>
                <Field label={t('rfi.answer')} name="text"><textarea id="ans-text" value={ans.text} onChange={(e) => setAns({ ...ans, text: e.target.value })} rows={4} required maxLength={4000} data-testid="ans-text" /></Field>
                <Field label={t('rfi.costImpactRs')} name="costImpact"><input id="ans-cost" value={ans.costImpact} onChange={(e) => setAns({ ...ans, costImpact: e.target.value })} inputMode="decimal" data-testid="ans-cost" /></Field>
                <Field label={t('rfi.timeImpact')} name="timeImpactDays"><input id="ans-days" value={ans.timeImpactDays} onChange={(e) => setAns({ ...ans, timeImpactDays: e.target.value })} inputMode="numeric" data-testid="ans-days" /></Field>
                <Field label={t('rfi.responseRevision')} name="drawingRevisionId"><select id="ans-revision" value={ans.drawingRevisionId} onChange={(e) => setAns({ ...ans, drawingRevisionId: e.target.value })} data-testid="ans-revision"><option value="">—</option>{revisions.map((v) => <option key={v.id} value={v.id}>{v.label} · {v.statusCode}</option>)}</select></Field>
                <Field label={t('rfi.instruction')} name="instructionRef"><input id="ans-instruction" value={ans.instructionRef} onChange={(e) => setAns({ ...ans, instructionRef: e.target.value })} maxLength={120} data-testid="ans-instruction" /></Field>
                <Field label={t('rfi.variation')} name="variationRef"><input id="ans-variation" value={ans.variationRef} onChange={(e) => setAns({ ...ans, variationRef: e.target.value })} maxLength={120} /></Field>
              </div>
              <div className="actions"><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'ans'} data-testid="ans-save">{w('ans', t('rfi.saveAnswer'))}</button></div>
            </form>
          )}
        </div>
      )}
      {tab === 'files' && (
        <div className="mdm-panel" data-testid="rfi-files"><h2>{t('rfit.files')}</h2>
          {(c.edit || c.respond) && <FileUploader entity="engg_rfi" entityId={r.id} onDone={() => setUploaded((n) => n + 1)} />}
          <AttachmentList key={uploaded} entity="engg_rfi" entityId={r.id} canEdit={c.edit || c.respond} onReplace={() => {}} /></div>
      )}
      <p className="no-print hr-links"><Link to={`/engg/rfis?filter[projectId]=${r.projectId}`}>{t('nav.rfis')}</Link> · <Link to={`/engg/rfi-dashboard?projectId=${r.projectId}`}>{t('rfid.title')}</Link></p>
    </section>
  );
}
