import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { AttachmentList, FileUploader } from '../core/components/Attachments.jsx';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { Tabs } from '../proj/parts.jsx';
import { ISSUE_MODES, LETTER_TONE, fetchEnggFile, lt } from './api.js';
import { checkAck, checkLetterEdit } from './checks.js';
import { useSearch } from './parts.jsx';
import { AsOf, FormSummary, ReasonPanel, useAct, useAddressTab } from '../bd/cls.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import './engg-cls.css';

// Letter (part 11.05): the letter with its scan, thread, links and response; an outward letter shows its approval and, once approved, its number and letterhead.
// P353: read in India time with Refresh; the tab in the address (a reload, a shared link and Back return to it); a link without a letter says so and leads back to the register; sending for approval,
// closing, issuing and deleting asked first with the letter; withdrawing, cancelling and reopening or the corrigendum ask why on the page (a dismissed browser prompt sent nothing and said nothing), the
// new letter opened; the edit checked before Save (a subject of 3 to 300, the reply date) and the acknowledgement before it is recorded (who, 2 to 160), each in a summary linked to the field with the
// values kept (Acknowledge was greyed out without saying why); a change by another person refused and not overwritten (the version read is sent); the thread a labelled list with its depth; print
// saying it is working and what went wrong; one action at a time; 44 px targets. The number, the letterhead, the reply status and who may act stay the server's (`can`).
const mineOf = (t, f) => ({ form: t('cls.fixFirst'), fields: Object.fromEntries(Object.entries(f).map(([k, v]) => [k, t(`check.${v}`)])) });
const TABS = ['details', 'thread', 'links', 'files'];
const EDIT = { subject: 'lt-e-subject', bodyText: 'lt-e-body', responseDue: 'lt-e-responseDue' };
const ACK = { ackBy: 'lt-ackby', ackNote: 'lt-acknote', ackOn: 'lt-ackby' };
const ISS = { issueMode: 'lt-mode', deliveryRef: 'lt-delivery', issuedOn: 'lt-mode' };
export default function LetterPage() {
  const t = useT('engg');
  const qc = useQueryClient();
  const id = Number(useSearch().get('id')) || null;
  const q = useQuery({ queryKey: ['engg', 'letter', id], queryFn: () => lt.get(id), enabled: Boolean(id), retry: false });
  const th = useQuery({ queryKey: ['engg', 'letter-thread', id], queryFn: () => lt.thread(id), enabled: Boolean(id) && q.isSuccess, retry: false });
  const [tab0, setTab] = useAddressTab('details'); const tab = TABS.includes(tab0) ? tab0 : 'details';
  const act = useAct('engg'); const { error, note, busy } = act;
  const [at, setAt] = useState(null); const [uploaded, setUploaded] = useState(0); const [edit, setEdit] = useState(null);
  const [iss, setIss] = useState({ issueMode: 'EMAIL', deliveryRef: '' }); const [ack, setAck] = useState({ ackBy: '', ackNote: '' });
  usePageTitle(q.data ? `${q.data.letterNo ?? t('letter.draft')} ${q.data.subject}` : t('letter.title'));
  if (!id) return <section aria-labelledby="lt-h" data-testid="lt-none" className="hr-cls bd-pages"><PageHeader id="lt-h" title={t('letter.title')} subtitle={<>{t('letter.noId')} <Link to="/engg/letters">{t('nav.letters')}</Link></>} /></section>;
  if (q.error?.status === 403) return <NoPermission what={t('nav.letters')} permission="engg.letter.view" />;
  if (q.isPending) return <Skeleton label={t('letter.title')} rows={5} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const l = q.data; const c = l.can; const name = l.letterNo ?? t('letter.draft');
  const w = (key, text) => (busy === key ? t('cls.working') : text);
  const run = (key, fn, done, where = null) => { setAt(where); return act.run(key, fn, done); };
  const label = { subject: t('letter.subject'), bodyText: t('letter.body'), responseDue: t('letter.responseDue'), ackBy: t('letter.ackBy'), ackNote: t('letter.ackNote'), ackOn: t('letter.ackBy'), issueMode: t('letter.mode'), deliveryRef: t('letter.deliveryRef'), issuedOn: t('letter.mode') };
  const items = (map, first) => Object.entries(error?.fields ?? {}).map(([k, m]) => [map[k.split('.')[0]] ?? first, label[k.split('.')[0]] ?? k, m]);
  const save = async (e) => {
    e.preventDefault(); setAt('edit');
    const bad = checkLetterEdit(edit); if (Object.keys(bad).length) { act.setError(mineOf(t, bad)); return; }
    if (await run('save', () => lt.update(l.id, { subject: edit.subject.trim(), bodyText: edit.bodyText, responseDue: edit.responseDue || null, rowVersion: l.rowVersion }), t('dwg.saved'), 'edit')) setEdit(null);
  };
  const issue = (e) => { e.preventDefault(); setAt('issue'); if (act.ask(t('letter.issueAsk', { no: name, party: l.party, mode: t(`lmode.${iss.issueMode}`) }))) run('issue', () => lt.act(l.id, 'issue', { issueMode: iss.issueMode, deliveryRef: iss.deliveryRef.trim() || null }), t('letter.issued'), 'issue'); };
  const acknowledge = async (e) => {
    e.preventDefault(); setAt('ack');
    const bad = checkAck(ack); if (Object.keys(bad).length) { act.setError(mineOf(t, bad)); return; }
    await run('ack', () => lt.act(l.id, 'acknowledge', { ackBy: ack.ackBy.trim(), ackNote: ack.ackNote.trim() || null }), t('letter.acknowledged'), 'ack');
  };
  const asked = { withdraw: [t('act.withdraw'), t('rev.withdrawn')], cancel: [t('act.cancel'), t('letter.cancelled')], amend: [l.direction === 'IN' ? t('letter.reopen') : t('letter.corrigendum'), null] }[act.asking];
  const askSend = async (reason) => {
    const x = await act.run(act.asking, () => lt.act(l.id, act.asking, { reason }), asked[1], act.setAskError);
    if (x && act.asking === 'amend' && x.id && x.id !== l.id) navigateTo(`/engg/letter?id=${x.id}`, { force: true });
    return Boolean(x);
  };
  const why = (k) => { setAt(null); act.reason(k); };
  return (
    <section aria-labelledby="lt-h" data-testid="letter" data-status={l.status} data-direction={l.direction} data-number={l.letterNo ?? ''} className="hr-cls bd-pages" aria-busy={Boolean(busy)}>
      <header>
        <PageHeader id="lt-h" title={<>{name} · {l.subject} <StatusBadge status={LETTER_TONE[l.status]} label={t(`lst.${l.status}`)} /></>} subtitle={<>{l.projectCode} · {l.direction === 'IN' ? t('letter.inward') : t('letter.outward')} · {l.party} · {t(`lcat.${l.category}`)}{l.clauseRef ? ` · ${t('letter.clause')} ${l.clauseRef}` : ''}{l.contractual ? ` · ${t('letter.contractual')}` : ''}{l.confidentiality === 'CONFIDENTIAL' ? ` · ${t('letter.confidential')}` : ''}</>} />
        <AsOf query={q} t={t} testid="lt-asof" />
        {l.direction === 'IN' && <p data-testid="lt-response">{t('letter.responseDue')}: {l.responseDue ?? '—'} · <strong>{t(`lresp.${l.responseStatus}`)}</strong>{l.overdue ? ` (${t('dwg.overdue')})` : ''}</p>}
        {at === null && <FormSummary title={error?.form ?? ''} items={[]} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="lt-act-error" />}
        {note && <p className="mdm-banner" role="status" data-testid="lt-note">{note}</p>}
        <div className="actions-row no-print">
          {c.edit && <button type="button" className="btn" disabled={Boolean(busy)} aria-expanded={Boolean(edit)} onClick={() => { setAt('edit'); act.setError(null); setEdit(edit ? null : { subject: l.subject, bodyText: l.bodyText ?? '', responseDue: l.responseDue ?? '' }); }} data-testid="lt-edit">{t('act.edit')}</button>}
          {c.submit && <button type="button" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'submit'} onClick={() => { if (act.ask(t('letter.sendAsk', { subject: l.subject, party: l.party }))) run('submit', () => lt.act(l.id, 'submit'), t('letter.sent')); }} data-testid="lt-submit">{w('submit', t('letter.sendApproval'))}</button>}
          {c.close && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'close'} onClick={() => { if (act.ask(t('letter.closeAsk', { no: name }))) run('close', () => lt.act(l.id, 'close'), t('letter.closed')); }} data-testid="lt-close">{w('close', t('letter.close'))}</button>}
          {c.reply && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => navigateTo(`/engg/letter-draft?parent=${l.id}&projectId=${l.projectId}`)} data-testid="lt-reply">{t('letter.reply')}</button>}
          {c.withdraw && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => why('withdraw')} data-testid="lt-withdraw">{t('act.withdraw')}</button>}
          {c.cancel && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => why('cancel')} data-testid="lt-cancel">{t('act.cancel')}</button>}
          {c.amend && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => why('amend')} data-testid="lt-amend">{l.direction === 'IN' ? t('letter.reopen') : t('letter.corrigendum')}</button>}
          {c.delete && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'delete'} onClick={async () => { if (act.ask(t('letter.deleteAsk', { subject: l.subject })) && await run('delete', () => lt.remove(l.id))) navigateTo('/engg/letters', { force: true }); }} data-testid="lt-delete">{w('delete', t('act.delete'))}</button>}
          {c.print && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'print'} onClick={() => run('print', () => fetchEnggFile(`/letters/${l.id}/print`, { open: true, name: `${l.letterNo ?? 'letter'}.html`, t }), null)} data-testid="lt-print">{w('print', l.onLetterhead ? t('letter.printLetterhead') : t('act.print'))}</button>}
          {l.workflowInstanceId && <span className="hr-links"><Link to={`/workflow/instance?id=${l.workflowInstanceId}`}>{t('rev.approval')}</Link></span>}
        </div>
        {asked && <ReasonPanel title={`${asked[0]}: ${name}`} label={t('f.reason')} short={t('check.reason5')} go={asked[0]} working={t('cls.working')} close={t('act.close')} busy={Boolean(busy)} error={act.askError?.form}
          onSend={askSend} onClose={act.stop} testid="lt-reason" />}
      </header>
      {c.issue && (
        <form className="mdm-panel" aria-label={t('letter.issue')} data-testid="lt-issue-form" onSubmit={issue} noValidate>
          <h2>{t('letter.issue')}</h2>
          {at === 'issue' && <FormSummary title={error?.form ?? ''} items={items(ISS, 'lt-mode')} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="lt-issue-error" />}
          <div className="form-grid">
            <Field label={t('letter.mode')} name="issueMode"><select id="lt-mode" value={iss.issueMode} onChange={(e) => setIss({ ...iss, issueMode: e.target.value })} data-testid="lt-mode">{ISSUE_MODES.map((k) => <option key={k} value={k}>{t(`lmode.${k}`)}</option>)}</select></Field>
            <Field label={t('letter.deliveryRef')} name="deliveryRef"><input id="lt-delivery" value={iss.deliveryRef} onChange={(e) => setIss({ ...iss, deliveryRef: e.target.value })} maxLength={160} data-testid="lt-delivery" /></Field>
          </div>
          <div className="actions"><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'issue'} data-testid="lt-issue">{w('issue', t('letter.issue'))}</button></div>
        </form>
      )}
      {c.acknowledge && (
        <form className="mdm-panel" aria-label={t('letter.acknowledge')} data-testid="lt-ack-form" onSubmit={acknowledge} noValidate>
          <h2>{t('letter.acknowledge')}</h2>
          {at === 'ack' && <FormSummary title={error?.form ?? ''} items={items(ACK, 'lt-ackby')} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="lt-ack-error" />}
          <div className="form-grid">
            <Field label={t('letter.ackBy')} name="ackBy"><input id="lt-ackby" value={ack.ackBy} onChange={(e) => setAck({ ...ack, ackBy: e.target.value })} required maxLength={160} data-testid="lt-ackby" /></Field>
            <Field label={t('letter.ackNote')} name="ackNote"><input id="lt-acknote" value={ack.ackNote} onChange={(e) => setAck({ ...ack, ackNote: e.target.value })} maxLength={1000} data-testid="lt-acknote" /></Field>
          </div>
          <div className="actions"><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'ack'} data-testid="lt-ack">{w('ack', t('letter.acknowledge'))}</button></div>
        </form>
      )}
      {edit && (
        <form className="mdm-panel" aria-label={t('act.edit')} data-testid="lt-edit-form" onSubmit={save} noValidate>
          {at === 'edit' && <FormSummary title={error?.form ?? ''} items={items(EDIT, 'lt-e-subject')} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="lt-edit-error" />}
          <div className="form-grid">
            <Field label={t('letter.subject')} name="subject"><input id="lt-e-subject" value={edit.subject} onChange={(e) => setEdit({ ...edit, subject: e.target.value })} required maxLength={300} data-testid="lt-e-subject" /></Field>
            {l.direction === 'OUT' && <Field label={t('letter.body')} name="bodyText"><textarea id="lt-e-body" value={edit.bodyText} onChange={(e) => setEdit({ ...edit, bodyText: e.target.value })} rows={8} maxLength={20000} data-testid="lt-e-body" /></Field>}
            {l.direction === 'IN' && <Field label={t('letter.responseDue')} name="responseDue"><input id="lt-e-responseDue" type="date" value={edit.responseDue} onChange={(e) => setEdit({ ...edit, responseDue: e.target.value })} data-testid="lt-e-responseDue" /></Field>}
          </div>
          <div className="actions"><button type="button" className="btn" onClick={() => { setEdit(null); act.setError(null); }}>{t('act.close')}</button><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'save'} data-testid="lt-save">{w('save', t('act.save'))}</button></div>
        </form>
      )}
      <Tabs tabs={TABS} active={tab} onChange={setTab} label={t('letter.title')} labelOf={(k) => t(`ltab.${k}`)} />
      {tab === 'details' && (
        <div className="mdm-panel" data-testid="lt-details"><dl className="eg-dl">
          <div><dt>{t('letter.theirRef')}</dt><dd>{l.theirRef || '—'}</dd></div>
          <div><dt>{t('letter.date')}</dt><dd>{l.letterDate}{l.receivedOn ? ` (${t('letter.receivedOn')} ${l.receivedOn})` : ''}{l.issuedOn ? ` (${t('rev.issuedOn')} ${l.issuedOn})` : ''}</dd></div>
          <div><dt>{t('letter.assignedTo')}</dt><dd>{l.assignedTo || '—'}</dd></div><div><dt>{t('letter.tags')}</dt><dd>{l.tagList.length ? l.tagList.join(', ') : '—'}</dd></div>
          {l.timeBar && <div><dt>{t('tb.serves')}</dt><dd data-testid="lt-timebar"><Link to={`/engg/time-bars?projectId=${l.projectId}`}>{l.timeBar.barNo}</Link> · {l.timeBar.deadline} · {t(`tbs.${l.timeBar.status}`)}</dd></div>}
          {l.issueMode && <div><dt>{t('letter.mode')}</dt><dd data-testid="lt-issued-mode">{t(`lmode.${l.issueMode}`)}{l.deliveryRef ? ` · ${l.deliveryRef}` : ''}</dd></div>}
          {l.ackOn && <div><dt>{t('letter.acknowledge')}</dt><dd data-testid="lt-acked">{l.ackBy} · {l.ackOn}{l.ackNote ? ` · ${l.ackNote}` : ''}</dd></div>}
          {l.parent && <div><dt>{t('letter.answers')}</dt><dd><Link to={`/engg/letter?id=${l.parent.id}`}>{l.parent.letterNo ?? l.parent.subject}</Link></dd></div>}
        </dl>{l.bodyText && <><h2>{t('letter.body')}</h2><p className="eg-pre">{l.bodyText}</p></>}</div>
      )}
      {tab === 'thread' && (
        <div className="mdm-panel" data-testid="lt-thread"><h2 id="lt-thread-h">{t('ltab.thread')}</h2>
          {!th.data ? <Skeleton label={t('ltab.thread')} rows={2} /> : <ul className="eg-thread" aria-labelledby="lt-thread-h">{th.data.letters.map((x) => <li key={x.id} className="eg-thread-item" style={{ '--eg-depth': x.depth }} data-testid={`lt-th-${x.id}`} data-current={x.id === id ? '1' : '0'} aria-current={x.id === id ? 'true' : undefined}><span aria-hidden="true">{x.direction === 'IN' ? '←' : '→'}</span> <span className="sr-only">{x.direction === 'IN' ? t('letter.inward') : t('letter.outward')}</span> <Link to={`/engg/letter?id=${x.id}`}>{x.letterNo ?? t('letter.draft')}</Link> · {x.subject} · {t(`lst.${x.status}`)}{x.overdue ? ` · ${t('dwg.overdue')}` : ''}</li>)}</ul>}</div>
      )}
      {tab === 'links' && (
        <div className="mdm-panel" data-testid="lt-links"><h2>{t('ltab.links')}</h2>
          {l.links.length === 0 ? <p className="muted">{t('dwg.noLinks')}</p> : <ul className="mdm-list">{l.links.map((x) => <li key={x.id}>{t(`lent.${x.entity}`)}: {x.entity === 'RFI' && x.entityId ? <Link to={`/engg/rfi?id=${x.entityId}`}>{x.ref}</Link> : x.entity === 'DRAWING' && x.entityId ? <Link to={`/engg/drawing?id=${x.entityId}`}>{x.ref}</Link> : x.ref}</li>)}</ul>}</div>
      )}
      {tab === 'files' && (
        <div className="mdm-panel" data-testid="lt-files"><h2>{t('ltab.files')}</h2>
          {(c.edit || c.issue) && <FileUploader entity="engg_letter" entityId={l.id} onDone={() => { setUploaded((n) => n + 1); qc.invalidateQueries({ queryKey: ['engg'] }); }} />}
          <AttachmentList key={uploaded} entity="engg_letter" entityId={l.id} canEdit={c.edit || c.issue} onReplace={() => {}} /></div>
      )}
    </section>
  );
}
