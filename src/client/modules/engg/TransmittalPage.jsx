import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { RESPONSES, TX_TONE, dayIST, eg, fetchEnggFile } from './api.js';
import { checkResponses } from './checks.js';
import { useSearch } from './parts.jsx';
import { AsOf, FormSummary, ReasonPanel, eventWords, useAct, whenIST } from '../bd/cls.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import './engg-cls.css';

// Transmittal (part 11.01, FR-03): the covering record, its drawings with the response codes A to D, and the actions along its life.
// P338: read in India time with Refresh; issuing (or sending for approval) and deleting a draft asked first with the party and the number of drawings; withdrawing, cancelling and amending ask why on the
// page (a dismissed browser prompt sent nothing and said nothing), amending opening the new transmittal; the responses checked before sending (at least one code; B, C and D with their comments) in a
// summary linked to the drawing's comment, the codes and comments kept (Record was greyed out without saying why); one action at a time, each saying it is working; print saying what went wrong (it closed
// silently); the history in India time; the drawings a labelled scroll region with row headers; 44 px targets. The approval trail, response rules and who may act stay the server's (`can`).
const mineOf = (t, f) => ({ form: t('cls.fixFirst'), fields: Object.fromEntries(Object.entries(f).map(([k, v]) => [k, t(`check.${v}`)])) });
export default function TransmittalPage() {
  const t = useT('engg');
  const id = Number(useSearch().get('id')) || null;
  const q = useQuery({ queryKey: ['engg', 'transmittal', id], queryFn: () => eg.transmittal(id), enabled: Boolean(id), retry: false });
  const h = useQuery({ queryKey: ['engg', 'transmittal-history', id], queryFn: () => eg.transmittalHistory(id), enabled: Boolean(id) && q.isSuccess, retry: false });
  const act = useAct('engg'); const { error, note, busy } = act;
  const [resp, setResp] = useState({}); const [at, setAt] = useState(null);
  usePageTitle(q.data ? `${q.data.docNo} ${q.data.party}` : t('tx.title'));
  if (!id) return <section aria-labelledby="tx-h" data-testid="tx-none" className="hr-cls bd-pages"><PageHeader id="tx-h" title={t('tx.title')} subtitle={<>{t('dwg.noId')} <Link to="/engg/transmittals">{t('nav.transmittals')}</Link></>} /></section>;
  if (q.error?.status === 403) return <NoPermission what={t('nav.transmittals')} permission="engg.transmittal.view" />;
  if (q.isPending) return <Skeleton label={t('tx.title')} rows={5} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const x = q.data; const c = x.can;
  const w = (key, text) => (busy === key ? t('cls.working') : text);
  const run = (key, fn, done, where = null) => { setAt(where); return act.run(key, fn, done); };
  const send = async (e) => {
    e.preventDefault(); setAt('resp');
    const bad = checkResponses(x.items, resp); if (Object.keys(bad).length) { act.setError(mineOf(t, bad)); return; }
    const answers = x.items.filter((i) => !i.responseCode && resp[i.id]?.code).map((i) => ({ itemId: i.id, code: resp[i.id].code, comments: resp[i.id].comments?.trim() || null, date: dayIST() }));
    if (await run('resp', () => eg.transmittalAct(x.id, 'responses', { responses: answers }), t('tx.responded'), 'resp')) setResp({});
  };
  const itemOf = (k) => x.items.find((i) => `item.${i.id}` === k);
  const respItems = Object.entries(error?.fields ?? {}).map(([k, m]) => { const i = itemOf(k); return i ? [`tx-comment-${i.drawingNo}`, i.drawingNo, m] : [x.items.find((j) => !j.responseCode) ? `tx-code-${x.items.find((j) => !j.responseCode).drawingNo}` : 'tx-items', t('tx.response'), m]; });
  const asked = { withdraw: [t('act.withdraw'), t('tx.withdrawn')], cancel: [t('act.cancel'), t('tx.cancelled')], amend: [t('act.amend'), null] }[act.asking];
  const askSend = async (reason) => {
    const r = await act.run(act.asking, () => eg.transmittalAct(x.id, act.asking, { reason }), asked[1], act.setAskError);
    if (r && act.asking === 'amend' && r.id) navigateTo(`/engg/transmittal?id=${r.id}`, { force: true });
    return Boolean(r);
  };
  const submitText = x.needsApproval ? t('tx.submitApproval') : x.direction === 'IN' ? t('tx.register') : t('tx.issue');
  return (
    <section aria-labelledby="tx-h" data-testid="transmittal" data-status={x.status} className="hr-cls bd-pages" aria-busy={Boolean(busy)}>
      <header>
        <PageHeader id="tx-h" title={<>{x.docNo} · {x.party} <StatusBadge status={TX_TONE[x.status]} label={t(`txs.${x.status}`)} /></>} subtitle={<>{x.projectCode} · {t(`dir.${x.direction}`)} · {t(`purpose.${x.purpose}`)}{x.issuedOn ? ` · ${t('tx.issuedOn')}: ${x.issuedOn}` : ''}{x.dueOn ? ` · ${t('tx.due')}: ${x.dueOn}` : ''}{x.overdue ? ` · ${t('dwg.overdue')}` : ''}{x.contact ? ` · ${x.contact}` : ''}</>} />
        <AsOf query={q} t={t} testid="tx-asof" />
        {x.coverNote && <p data-testid="tx-cover">{x.coverNote}</p>}
        {at === null && <FormSummary title={error?.form ?? ''} items={[]} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="tx-act-error" />}
        {note && <p className="mdm-banner" role="status" data-testid="tx-note">{note}</p>}
        {busy && <p className="muted small" role="status">{t('cls.working')}</p>}
        <div className="actions-row no-print">
          {c.submit && <button type="button" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'submit'} onClick={() => { if (act.ask(t(x.needsApproval ? 'tx.submitAsk' : 'tx.issueAsk', { no: x.docNo, party: x.party, n: x.items.length }))) run('submit', () => eg.transmittalAct(x.id, 'submit'), x.needsApproval ? t('tx.sentForApproval') : t('tx.issued')); }} data-testid="tx-submit">{w('submit', submitText)}</button>}
          {c.withdraw && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => { setAt(null); act.reason('withdraw'); }} data-testid="tx-withdraw">{t('act.withdraw')}</button>}
          {c.cancel && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => { setAt(null); act.reason('cancel'); }} data-testid="tx-cancel">{t('act.cancel')}</button>}
          {c.amend && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => { setAt(null); act.reason('amend'); }} data-testid="tx-amend">{t('act.amend')}</button>}
          {c.delete && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'delete'} onClick={async () => { if (act.ask(t('tx.deleteAsk', { no: x.docNo, party: x.party }))) { if (await run('delete', () => eg.removeTransmittal(x.id), null)) navigateTo('/engg/transmittals', { force: true }); } }} data-testid="tx-delete">{w('delete', t('act.delete'))}</button>}
          {c.print && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'print'} onClick={() => run('print', () => fetchEnggFile(`/transmittals/${x.id}/print`, { open: true, name: `${x.docNo}.html`, t }), null)} data-testid="tx-print">{w('print', t('act.print'))}</button>}
          {x.workflowInstanceId && <span className="hr-links"><Link to={`/workflow/instance?id=${x.workflowInstanceId}`}>{t('rev.approval')}</Link></span>}
        </div>
        {asked && <ReasonPanel title={`${asked[0]}: ${x.docNo}`} label={t('f.reason')} short={t('check.reason5')} go={asked[0]} working={t('cls.working')} close={t('act.close')} busy={Boolean(busy)} error={act.askError?.form}
          onSend={askSend} onClose={act.stop} testid="tx-reason" />}
      </header>
      <form className="mdm-panel" aria-label={t('tx.drawings')} data-testid="tx-items" id="tx-items" onSubmit={send} noValidate>
        <h2 id="tx-items-h">{t('tx.drawings')}</h2>
        {at === 'resp' && <FormSummary title={error?.form ?? ''} items={respItems} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="tx-resp-error" />}
        <div className="table-wrap" role="region" aria-labelledby="tx-items-h" tabIndex={0}><table><thead><tr><th scope="col">{t('col.drawingNo')}</th><th scope="col">{t('col.title')}</th><th scope="col">{t('f.revision')}</th><th scope="col">{t('tx.copies')}</th><th scope="col">{t('tx.response')}</th></tr></thead>
          <tbody>{x.items.map((i) => (
            <tr key={i.id} data-testid={`tx-item-${i.drawingNo}`} data-response={i.responseCode ?? ''}>
              <th scope="row"><Link to={`/engg/drawing?id=${i.drawingId}`}>{i.drawingNo}</Link></th><td>{i.title}</td>
              <td>{i.revision} {t(`code.${i.statusCode}`)}{i.banner ? <> <strong>{i.banner}</strong></> : null}</td><td className="num">{i.copies}</td>
              <td>{i.responseCode ? <span data-testid={`tx-resp-${i.drawingNo}`}>{i.responseLabel}{i.comments ? ` — ${i.comments}` : ''}</span> : c.respond ? (
                <span className="eg-resp">
                  <select id={`tx-code-${i.drawingNo}`} aria-label={`${t('tx.response')}: ${i.drawingNo}`} value={resp[i.id]?.code ?? ''} onChange={(e) => setResp({ ...resp, [i.id]: { ...resp[i.id], code: e.target.value } })} data-testid={`tx-code-${i.drawingNo}`}><option value="">—</option>{RESPONSES.map((k) => <option key={k} value={k}>{k} {t(`resp.${k}`)}</option>)}</select>
                  <input id={`tx-comment-${i.drawingNo}`} aria-label={`${t('tx.comments')}: ${i.drawingNo}`} aria-invalid={Boolean(error?.fields?.[`item.${i.id}`])} value={resp[i.id]?.comments ?? ''} onChange={(e) => setResp({ ...resp, [i.id]: { ...resp[i.id], comments: e.target.value } })} placeholder={t('tx.comments')} maxLength={1000} data-testid={`tx-comment-${i.drawingNo}`} />
                </span>) : '—'}</td>
            </tr>))}</tbody></table></div>
        {c.respond && <div className="actions"><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'resp'} data-testid="tx-respond">{w('resp', t('tx.recordResponses'))}</button></div>}
      </form>
      <div className="mdm-panel" data-testid="tx-history"><h2>{t('dwg.history')}</h2>
        <ol className="mdm-list">{(h.data?.audit ?? []).map((a, n) => <li key={n}><span className="muted small">{whenIST(a.at)}</span> · {a.actor} · {eventWords(a.action)}{a.reason ? ` — ${a.reason}` : ''}</li>)}</ol></div>
      <p className="no-print hr-links"><Link to={`/engg/transmittals?filter[projectId]=${x.projectId}`}>{t('nav.transmittals')}</Link> · <Link to={`/engg/drawings?filter[projectId]=${x.projectId}`}>{t('nav.drawings')}</Link></p>
    </section>
  );
}
