import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, usePageTitle } from '../core/pages/ui.jsx';
import { Tabs } from '../proj/parts.jsx';
import { ep, fetchEnggFile } from './api.js';
import { checkComment, checkHold } from './checks.js';
import { useSearch } from './parts.jsx';
import { AsOf, FormSummary, ReasonPanel, useAct, useAddressTab } from '../bd/cls.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import './engg-cls.css';

// Deliverable (part 11.04): the milestones with plan and actual, the IFC release, the client comment resolution sheet per revision and the holds.
// P349: read in India time with Refresh; the tab in the address (a reload, a shared link and Back return to it; the progress page opens the holds); sending the IFC release and recording a milestone as done
// today asked first; withdrawing, reopening and cancelling ask why on the page and clearing a hold asks how it was cleared (a dismissed browser prompt sent nothing and said nothing); a client comment, a
// reply and a hold checked before sending in a summary linked to the field with the values kept (the buttons were greyed out without saying why), what the server refuses said there; print saying what went
// wrong; one action at a time, each saying it is working; the milestones and comments labelled scroll regions with row headers; the hold's boxes 44 px; 44 px targets. Progress, the IFC release chain and
// who may act stay the server's (`can`); IFC counts only once the release is approved.
const mineOf = (t, f) => ({ form: t('cls.fixFirst'), fields: Object.fromEntries(Object.entries(f).map(([k, v]) => [k, t(`check.${v}`)])) });
const TABS = ['milestones', 'crs', 'holds'];
export default function DeliverablePage() {
  const t = useT('engg');
  const id = Number(useSearch().get('id')) || null;
  const q = useQuery({ queryKey: ['engg', 'deliverable', id], queryFn: () => ep.deliverable(id), enabled: Boolean(id), retry: false });
  const [tab0, setTab] = useAddressTab('milestones'); const tab = TABS.includes(tab0) ? tab0 : 'milestones';
  const act = useAct('engg'); const { error, note, busy } = act;
  const [at, setAt] = useState(null); const [cm, setCm] = useState({ revision: 'A', comment: '' }); const [reply, setReply] = useState({});
  const [hold, setHold] = useState({ description: '', impactProcurement: false, impactConstruction: false, poRef: '', activityRef: '' });
  usePageTitle(q.data ? `${q.data.deliverableNo} ${q.data.title}` : t('del.title'));
  if (!id) return <section aria-labelledby="del-h" data-testid="del-none" className="hr-cls bd-pages"><PageHeader id="del-h" title={t('del.title')} subtitle={<>{t('del.noId')} <Link to="/engg/deliverables">{t('nav.deliverables')}</Link></>} /></section>;
  if (q.error?.status === 403) return <NoPermission what={t('nav.deliverables')} permission="engg.deliverable.view" />;
  if (q.isPending) return <Skeleton label={t('del.title')} rows={5} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const d = q.data; const c = d.can;
  const w = (key, text) => (busy === key ? t('cls.working') : text);
  const run = (key, fn, done, where = null) => { setAt(where); return act.run(key, fn, done); };
  const label = { revision: t('f.revision'), comment: t('crs.comment'), description: t('hold.description'), poRef: t('hold.po'), activityRef: t('f.activity') };
  const summary = (where, map, testid) => at === where && <FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [map[k.split('.')[0]] ?? Object.values(map)[0], label[k.split('.')[0]] ?? k, m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid={testid} />;
  const addComment = async (e) => {
    e.preventDefault(); setAt('crs');
    const bad = checkComment(cm); if (Object.keys(bad).length) { act.setError(mineOf(t, bad)); return; }
    if (await run('crs', () => ep.deliverableAct(d.id, 'comments', { revision: cm.revision.trim(), comment: cm.comment.trim() }), t('crs.added'), 'crs')) setCm({ ...cm, comment: '' });
  };
  const answer = async (x) => {
    const text = (reply[x.id] ?? '').trim(); setAt(`reply-${x.id}`);
    if (text.length < 3) { act.setError({ form: t('cls.fixFirst'), fields: { response: t('check.reply') } }); return; }
    if (await run(`reply-${x.id}`, () => ep.commentAct(x.id, 'respond', { response: text }), t('crs.responded'), `reply-${x.id}`)) setReply({ ...reply, [x.id]: '' });
  };
  const raise = async (e) => {
    e.preventDefault(); setAt('hold');
    const bad = checkHold(hold); if (Object.keys(bad).length) { act.setError(mineOf(t, bad)); return; }
    if (await run('hold', () => ep.raiseHold({ deliverableId: d.id, description: hold.description.trim(), impactProcurement: hold.impactProcurement, impactConstruction: hold.impactConstruction, poRef: hold.poRef.trim() || null, activityRef: hold.activityRef.trim() || null }), t('hold.raised'), 'hold')) setHold({ ...hold, description: '' });
  };
  const [kind, holdId] = String(act.asking ?? '').split(':');
  const heldNo = d.holds.find((h) => String(h.id) === holdId)?.holdNo;
  const asked = kind === 'clear' ? [t('hold.clear'), t('hold.clearedNote'), t('hold.howCleared'), 3] : { withdraw: [t('act.withdraw'), t('rev.withdrawn')], amend: [t('del.reopen'), t('del.reopened')], cancel: [t('act.cancel'), t('del.cancelled')] }[kind];
  const askSend = async (text) => Boolean(await act.run(act.asking, () => (kind === 'clear' ? ep.clearHold(Number(holdId), { note: text }) : ep.deliverableAct(d.id, kind, { reason: text })), asked[1], act.setAskError));
  const why = (k) => { setAt(null); act.reason(k); };
  return (
    <section aria-labelledby="del-h" data-testid="deliverable" data-milestone={d.milestone} data-progress={d.progress} data-release={d.releaseStatus} className="hr-cls bd-pages" aria-busy={Boolean(busy)}>
      <header>
        <PageHeader id="del-h" title={<>{d.deliverableNo} · {d.title} <StatusBadge status={d.registerStatus === 'CANCELLED' ? 'CANCELLED' : d.milestone === 'NOT_STARTED' ? 'DRAFT' : d.milestone === 'IFC' || d.milestone === 'ASBUILT' ? 'APPROVED' : 'ACTIVE'} label={d.registerStatus === 'CANCELLED' ? t('dwg.cancelled') : t(`mile.${d.milestone}`)} /></>} subtitle={<>{d.projectCode} · {t(`ddisc.${d.discipline}`)} · {t(`dtype.${d.type}`)}{d.packageName ? ` · ${d.packageName}` : ''} · {t('prog.weight')} {d.weight} · <strong data-testid="del-progress">{d.progress} %</strong>{d.overdue ? ` · ${t('dwg.overdue')}` : ''}{d.drawingId ? <> · <Link to={`/engg/drawing?id=${d.drawingId}`}>{d.drawingNo}</Link></> : null}</>} />
        <AsOf query={q} t={t} testid="del-asof" />
        {d.releaseStatus === 'PENDING' && <p className="mdm-banner" role="status" data-testid="del-pending">{t('del.releasePending')}</p>}
        {at === null && <FormSummary title={error?.form ?? ''} items={[]} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="del-act-error" />}
        {note && <p className="mdm-banner" role="status" data-testid="del-note">{note}</p>}
        <div className="actions-row no-print">
          {c.release && <button type="button" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'release'} onClick={() => { if (act.ask(t('del.releaseAsk', { no: d.deliverableNo }))) run('release', () => ep.deliverableAct(d.id, 'submit'), t('del.releaseSent')); }} data-testid="del-release">{w('release', t('del.release'))}</button>}
          {c.withdraw && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => why('withdraw')} data-testid="del-withdraw">{t('act.withdraw')}</button>}
          {c.amend && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => why('amend')} data-testid="del-amend">{t('del.reopen')}</button>}
          {c.cancel && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => why('cancel')} data-testid="del-cancel">{t('act.cancel')}</button>}
          {c.print && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'print'} onClick={() => run('print', () => fetchEnggFile(`/deliverables/${d.id}/print`, { open: true, name: `${d.deliverableNo}.html`, t }), null)} data-testid="del-print">{w('print', t('act.print'))}</button>}
          {d.workflowInstanceId && <span className="hr-links"><Link to={`/workflow/instance?id=${d.workflowInstanceId}`}>{t('rev.approval')}</Link></span>}
        </div>
        {asked && <ReasonPanel title={`${asked[0]}: ${kind === 'clear' ? heldNo : d.deliverableNo}`} label={asked[2] ?? t('f.reason')} min={asked[3] ?? 5} short={kind === 'clear' ? t('check.reply') : t('check.reason5')} go={asked[0]} working={t('cls.working')} close={t('act.close')} busy={Boolean(busy)} error={act.askError?.form}
          onSend={askSend} onClose={act.stop} testid="del-reason" />}
      </header>
      <Tabs tabs={TABS} active={tab} onChange={setTab} label={t('del.title')} labelOf={(k) => t(`delt.${k}`)} />
      {tab === 'milestones' && (
        <div className="mdm-panel" data-testid="del-milestones"><h2 id="del-ms-h">{t('delt.milestones')}</h2>
          <div className="table-wrap" role="region" aria-labelledby="del-ms-h" tabIndex={0}><table><thead><tr><th scope="col">{t('del.milestone')}</th><th scope="col">{t('col.planned')}</th><th scope="col">{t('del.actual')}</th><th scope="col">{t('col.status')}</th><th scope="col"><span className="sr-only">{t('act.actions')}</span></th></tr></thead>
            <tbody>{d.milestones.map((m) => (
              <tr key={m.code} data-testid={`ms-${m.code}`} data-state={m.state}><th scope="row">{t(`mile.${m.code}`)}</th><td>{m.plan ?? '—'}</td><td>{m.actual ?? '—'}{m.late ? ` (${t('del.late')})` : ''}</td><td>{t(`mstate.${m.state}`)}</td>
                <td>{c.edit && m.code !== 'IFC' && !m.actual && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === `ms-${m.code}`} aria-label={`${t('del.record')}: ${t(`mile.${m.code}`)}`} onClick={() => { if (act.ask(t('del.recordAsk', { milestone: t(`mile.${m.code}`), no: d.deliverableNo }))) run(`ms-${m.code}`, () => ep.deliverableAct(d.id, 'milestones', { milestone: m.code }), t('del.recorded')); }} data-testid={`ms-record-${m.code}`}>{w(`ms-${m.code}`, t('del.record'))}</button>}</td></tr>))}</tbody></table></div>
          <p className="muted">{t('del.ifcNote')}</p></div>
      )}
      {tab === 'crs' && (
        <div className="mdm-panel" data-testid="del-crs"><h2 id="del-crs-h">{t('delt.crs')}</h2>
          {c.edit && (
            <form aria-label={t('crs.add')} data-testid="crs-form" onSubmit={addComment} noValidate>
              {summary('crs', { revision: 'crs-revision', comment: 'crs-comment' }, 'crs-error')}
              <div className="form-grid">
                <Field label={t('f.revision')} name="revision"><input id="crs-revision" value={cm.revision} onChange={(e) => setCm({ ...cm, revision: e.target.value })} required maxLength={10} data-testid="crs-revision" /></Field>
                <Field label={t('crs.comment')} name="comment"><input id="crs-comment" value={cm.comment} onChange={(e) => setCm({ ...cm, comment: e.target.value })} required maxLength={2000} data-testid="crs-comment" /></Field>
              </div>
              <div className="actions"><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'crs'} data-testid="crs-add">{w('crs', t('crs.add'))}</button></div>
            </form>
          )}
          {d.comments.length === 0 ? <p className="muted">{t('crs.none')}</p> : (
            <div className="table-wrap" role="region" aria-labelledby="del-crs-h" tabIndex={0}><table><thead><tr><th scope="col">{t('f.revision')}</th><th scope="col">#</th><th scope="col">{t('crs.comment')}</th><th scope="col">{t('crs.response')}</th><th scope="col">{t('col.status')}</th><th scope="col"><span className="sr-only">{t('act.actions')}</span></th></tr></thead>
              <tbody>{d.comments.map((x) => (
                <tr key={x.id} data-testid={`crs-${x.revision}-${x.no}`} data-status={x.status}><th scope="row">{x.revision}</th><td>{x.no}</td><td>{x.comment}</td>
                  <td>{x.response ?? (c.edit && x.status !== 'CLOSED' ? <>
                    {at === `reply-${x.id}` && <FormSummary title={error?.form ?? ''} items={Object.values(error?.fields ?? {}).map((m) => [`crs-reply-${x.id}`, t('crs.response'), m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid={`crs-reply-error-${x.revision}-${x.no}`} />}
                    <input id={`crs-reply-${x.id}`} aria-label={`${t('crs.response')}: ${x.revision} #${x.no}`} value={reply[x.id] ?? ''} onChange={(e) => setReply({ ...reply, [x.id]: e.target.value })} data-testid={`crs-reply-${x.revision}-${x.no}`} maxLength={2000} /></> : '—')}</td>
                  <td>{t(`crsst.${x.status}`)}</td>
                  <td>{c.edit && x.status === 'OPEN' && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === `reply-${x.id}`} onClick={() => answer(x)} data-testid={`crs-respond-${x.revision}-${x.no}`}>{w(`reply-${x.id}`, t('crs.respond'))}</button>}
                    {c.edit && x.status === 'RESPONDED' && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === `close-${x.id}`} onClick={() => run(`close-${x.id}`, () => ep.commentAct(x.id, 'close'), t('crs.closed'))} data-testid={`crs-close-${x.revision}-${x.no}`}>{w(`close-${x.id}`, t('crs.close'))}</button>}</td></tr>))}</tbody></table></div>
          )}</div>
      )}
      {tab === 'holds' && (
        <div className="mdm-panel" data-testid="del-holds"><h2>{t('delt.holds')}</h2>
          {c.edit && (
            <form aria-label={t('hold.raise')} data-testid="hold-form" onSubmit={raise} noValidate>
              {summary('hold', { description: 'hold-description', poRef: 'hold-po', activityRef: 'hold-activity' }, 'hold-error')}
              <div className="form-grid">
                <Field label={t('hold.description')} name="description"><input id="hold-description" value={hold.description} onChange={(e) => setHold({ ...hold, description: e.target.value })} required maxLength={2000} data-testid="hold-description" /></Field>
                <Field label={t('hold.po')} name="poRef"><input id="hold-po" value={hold.poRef} onChange={(e) => setHold({ ...hold, poRef: e.target.value })} maxLength={80} data-testid="hold-po" /></Field>
                <Field label={t('f.activity')} name="activityRef"><input id="hold-activity" value={hold.activityRef} onChange={(e) => setHold({ ...hold, activityRef: e.target.value })} maxLength={120} /></Field>
              </div>
              <fieldset className="eg-checks"><legend>{t('hold.impact')}</legend>
                <label className="eg-check"><input type="checkbox" checked={hold.impactProcurement} onChange={(e) => setHold({ ...hold, impactProcurement: e.target.checked })} data-testid="hold-proc" /> {t('hold.procurement')}</label>
                <label className="eg-check"><input type="checkbox" checked={hold.impactConstruction} onChange={(e) => setHold({ ...hold, impactConstruction: e.target.checked })} data-testid="hold-cons" /> {t('hold.construction')}</label>
              </fieldset>
              <div className="actions"><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'hold'} data-testid="hold-raise">{w('hold', t('hold.raise'))}</button></div>
            </form>
          )}
          {d.holds.length === 0 ? <p className="muted">{t('prog.noHolds')}</p> : (
            <ul className="eg-cards">{d.holds.map((h) => (
              <li key={h.id} className="mdm-panel" data-testid={`hold-${h.holdNo}`} data-status={h.status}><strong>{h.holdNo}</strong> · {h.description} · {h.status === 'OPEN' ? t('hold.open') : `${t('hold.cleared')} ${h.clearedOn}`}{h.impactProcurement ? ` · ${t('hold.procurement')}` : ''}{h.impactConstruction ? ` · ${t('hold.construction')}` : ''}
                {c.edit && h.status === 'OPEN' && <div className="actions-row"><button type="button" className="btn" disabled={Boolean(busy)} onClick={() => why(`clear:${h.id}`)} data-testid={`hold-clear-${h.holdNo}`}>{t('hold.clear')}</button></div>}</li>))}</ul>
          )}</div>
      )}
      <p className="no-print hr-links"><Link to={`/engg/deliverables?filter[projectId]=${d.projectId}`}>{t('nav.deliverables')}</Link> · <Link to={`/engg/progress?projectId=${d.projectId}`}>{t('prog.title')}</Link></p>
    </section>
  );
}
