import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { KpiRow, KpiTile } from '../../platform/design/Kpi.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { useSearch } from '../site/parts.jsx';
import { JN_TONE, gl, money } from './api.js';
import { todayIst } from '../../platform/forms/dates.js';
import { FormErrors, check } from './masterParts.jsx';

// Part 23.01: the journals of the book (List Report) and one journal (its lines with their dimensions, its source document, its reversal, its approval).
const big = { minHeight: 'var(--erp-target-large)', fontSize: '1rem' };

/** The call runner of the general ledger pages: the error (form and fields), a note when done, and the lists refreshed. */
export function useGlRunner() {
  const qc = useQueryClient(); const [error, setError] = useState(null); const [note, setNote] = useState(null); const [busy, setBusy] = useState(false);
  const run = async (fn, done) => {
    setError(null); setNote(null); setBusy(true);
    try { const x = await fn(); if (done) setNote(done); qc.invalidateQueries({ queryKey: ['gl'] }); qc.invalidateQueries({ queryKey: ['list'] }); return x; }
    // the API client gives the server's field messages as details (P670: they never reached their fields)
    catch (e) { const list = e?.errors?.length ? e.errors : e?.details ?? []; setError({ form: e?.message ?? String(e), fields: list.length ? Object.fromEntries(list.filter((x) => x?.field).map((x) => [x.field, x.message])) : null, correlationId: e?.correlationId ?? null, status: e?.status ?? null }); return null; }
    finally { setBusy(false); }
  };
  return { error, setError, note, setNote, busy, run };
}
export function GlError({ error, id = 'gl-error' }) {
  if (!error?.form) return null;
  return <div className="field-error" role="alert" data-testid={id}><p>{error.form}{error.correlationId ? ` (${error.correlationId})` : ''}</p>{error.fields && <ul>{Object.entries(error.fields).map(([k, v]) => <li key={k}>{v}</li>)}</ul>}</div>;
}
/** P641–P645: whether the signed-in person holds a permission (the page offers an action only to who may use it; the server checks again). */
export const holds = (session, p) => Boolean(session.data?.permissions?.includes(p));

/** P641–P645: a file of the general ledger (CSV, PDF) made on the server: the button says it is working, and a failure is said on the page, not in a pop-up. */
export function useDownload() {
  const t = useT('fin'); const [busy, setBusy] = useState(false); const [failed, setFailed] = useState(null);
  const get = async (path, name) => { setBusy(true); setFailed(null); try { await gl.file(path, name); } catch { setFailed(t('act.exportFailed')); } finally { setBusy(false); } };
  return { busy, failed, get };
}
export function DownloadButton({ dl, path, name, label, testid }) {
  const t = useT('fin');
  return <button type="button" className="btn" disabled={dl.busy} aria-busy={dl.busy || undefined} onClick={() => dl.get(path, name)} data-testid={testid}>{dl.busy ? t('gl.exporting') : label}</button>;
}
export function DownloadError({ dl, testid }) { return dl.failed ? <p className="field-error" role="alert" data-testid={testid}>{dl.failed}</p> : null; }

/**
 * P641–P645: the question of an action asked on the page (it was a browser prompt or confirm, which a phone shows badly and a screen reader
 * cannot review): its heading takes the focus, the reason (at least 5 characters) and a date when the action needs them, Confirm and Not now.
 * Not now gives the focus back to the button that opened it.
 */
// P661–P665: `reasonLabel`, `reasonError`, `reasonMin` and `reasonMax` let a page ask for another short text the same way (an ARN, a token number, a remark the portal
// takes up to 50 characters); `serverError` shows the server's refusal inside the panel. Without them the panel is as before.
/** Gives the focus back to the element that opened a panel, or to its re-rendered twin when the page replaced it while the panel was open. */
export function refocus(el) { const id = el?.getAttribute?.('data-testid'); requestAnimationFrame(() => (el?.isConnected ? el : id ? document.querySelector(`[data-testid="${id}"]`) : null)?.focus?.()); }
export function AskPanel({ title, question, needReason = false, reasonLabel = null, reasonError = null, reasonMin = 5, reasonMax = 300, dateLabel = null, dateDefault = '', confirm, busy, onConfirm, onClose, serverError = null, testid }) {
  const t = useT('fin'); const [reason, setReason] = useState(''); const [date, setDate] = useState(dateDefault); const [err, setErr] = useState(null);
  const head = useRef(null); const opener = useRef(typeof document === 'undefined' ? null : document.activeElement);
  useEffect(() => { head.current?.focus(); }, []);
  // the button that opened the question takes the focus back; a page that hid it while asking renders it again, found by its test id (P661)
  const close = () => { onClose(); refocus(opener.current); };
  const go = (e) => { e.preventDefault(); if (!check(setErr, { reason: needReason && reason.trim().length < reasonMin && (reasonError ?? t('gl.v.reason')), date: Boolean(dateLabel) && !date && t('gl.v.date') }, (n) => t('masters.v.summary', { n }))) return; setErr(null); onConfirm({ reason: reason.trim(), date }); };
  const shown = err ?? serverError;
  return (
    <form className="mdm-panel gl-ask no-print" onSubmit={go} noValidate aria-labelledby={`${testid}-h`} data-testid={testid}>
      <h2 id={`${testid}-h`} tabIndex={-1} ref={head}>{title}</h2>
      {question && <p>{question}</p>}
      <FormErrors error={shown} labels={{ reason: reasonLabel ?? t('gl.reason'), date: dateLabel }} testid={`${testid}-errors`} />
      <div className="form-grid">
        {needReason && <Field label={reasonLabel ?? t('gl.reason')} name="reason" error={shown}>{reasonLabel ? <input name="reason" maxLength={reasonMax} value={reason} onChange={(e) => setReason(e.target.value)} data-testid={`${testid}-reason`} /> : <textarea name="reason" rows={2} maxLength={reasonMax} value={reason} onChange={(e) => setReason(e.target.value)} data-testid={`${testid}-reason`} />}</Field>}
        {dateLabel && <Field label={dateLabel} name="date" error={err}><input type="date" name="date" value={date} onChange={(e) => setDate(e.target.value)} data-testid={`${testid}-date`} /></Field>}
      </div>
      <div className="actions-row"><button type="submit" className="btn btn-primary" disabled={busy} data-testid={`${testid}-ok`}>{confirm}</button><button type="button" className="btn" onClick={close} data-testid={`${testid}-cancel`}>{t('masters.notNow')}</button></div>
    </form>
  );
}

export function JStatus({ x }) { const t = useT('fin'); return <StatusBadge status={JN_TONE[x.status]} label={t(`st.${x.status}`)} />; }

function Lines({ x }) {
  const t = useT('fin');
  return (
    <div className="table-scroll" data-testid="gl-lines"><table className="data-table gl-figures"><caption>{t('jn.lines')}</caption>
      <thead><tr><th scope="col">#</th><th scope="col">{t('jn.account')}</th><th scope="col">{t('jn.dims')}</th><th scope="col">{t('jn.lineNarration')}</th><th scope="col" className="num">{t('jn.debit')}</th><th scope="col" className="num">{t('jn.credit')}</th></tr></thead>
      <tbody>{x.lines.map((l) => (
        <tr key={l.id} data-testid={`gl-line-${l.lineNo}`}><td>{l.lineNo}</td><td><Link to={`/finance/ledger?accountId=${l.accountId}&to=${x.voucherDate}`}>{l.account}</Link></td>
          <td>{Object.entries(l.labels).filter(([, v]) => v).map(([k, v]) => <span key={k} className="chip">{v}</span>)}</td><td>{l.narration ?? ''}</td>
          <td className="num">{l.debit ? money(l.debit) : ''}</td><td className="num">{l.credit ? money(l.credit) : ''}</td></tr>))}</tbody>
      <tfoot><tr><th scope="row" colSpan={4}>{t('tb.total')}</th><td className="num" data-label={t('jn.debit')}><strong data-testid="gl-debit">{money(x.debit)}</strong></td><td className="num" data-label={t('jn.credit')}><strong data-testid="gl-credit">{money(x.credit)}</strong></td></tr></tfoot>
    </table></div>
  );
}

function Actions({ x }) {
  const t = useT('fin'); const { error, setError, note, busy, run } = useGlRunner(); const [comment, setComment] = useState(''); const can = x.can ?? {};
  const [ask, setAsk] = useState(null); const dl = useDownload();
  const hq = useQuery({ queryKey: ['gl', 'history', x.id, x.status], queryFn: () => gl.history(x.id), retry: false });
  const decide = (action) => { if (action !== 'approve' && comment.trim().length < 5) { setError({ form: t('act.sayWhy'), fields: { comment: t('gl.v.reason') } }); return; } run(() => gl.decide(x.taskId, action, comment.trim() || null), t(`done.${action}`)); };
  const asked = async ({ reason, date }) => {
    const a = ask; setAsk(null);
    if (a === 'withdraw' || a === 'cancel') await run(() => gl.act(x.id, a, { reason }), t(a === 'withdraw' ? 'act.withdrawn' : 'act.cancelled'));
    else if (a === 'delete') await run(async () => { await gl.remove(x.id); navigateTo('/finance/journals'); }, t('jn.deleted'));
    else if (a === 'reverse') await run(async () => { const rv = await gl.act(x.id, 'reverse', { reason, date }); navigateTo(`/finance/journals?id=${rv.id}`); return rv; }, t('jn.reversed'));
  };
  const open = (a) => () => setAsk(a);
  return (
    <>
      <GlError error={error} />{note && <p className="mdm-banner" role="status" data-testid="gl-note">{note}</p>}
      <div className="actions-row no-print">
        {can.edit && <Link className="btn" to={`/finance/journal-entry?id=${x.id}`} data-testid="gl-edit">{t('jn.edit')}</Link>}
        {can.submit && <button type="button" className="btn btn-primary" style={big} disabled={busy} onClick={() => run(() => gl.act(x.id, 'submit'), t('jn.submitted'))} data-testid="gl-submit">{t('act.submit')}</button>}
        {can.withdraw && <button type="button" className="btn" disabled={busy} aria-expanded={ask === 'withdraw'} onClick={open('withdraw')} data-testid="gl-withdraw">{t('act.withdraw')}</button>}
        {can.cancel && <button type="button" className="btn" disabled={busy} aria-expanded={ask === 'cancel'} onClick={open('cancel')} data-testid="gl-cancel">{t('act.cancel')}</button>}
        {can.delete && <button type="button" className="btn" disabled={busy} aria-expanded={ask === 'delete'} onClick={open('delete')} data-testid="gl-delete">{t('jn.delete')}</button>}
        {can.reverse && <button type="button" className="btn" disabled={busy} aria-expanded={ask === 'reverse'} onClick={open('reverse')} data-testid="gl-reverse">{t('jn.reverse')}</button>}
        {can.print && <DownloadButton dl={dl} path={`/journals/${x.id}/print`} name={`${x.docNo.replaceAll('/', '-')}.pdf`} label={t('act.print')} testid="gl-print" />}
      </div>
      <DownloadError dl={dl} testid="gl-print-error" />
      {ask && <AskPanel key={ask} testid="gl-ask" busy={busy} onClose={() => setAsk(null)} onConfirm={asked}
        title={ask === 'delete' ? t('jn.delete') : ask === 'reverse' ? t('jn.reverse') : t(`act.${ask}`)}
        question={ask === 'delete' ? t('jn.confirmDelete') : ask === 'reverse' ? t('gl.reverseQuestion', { doc: x.docNo }) : t('gl.reasonQuestion', { doc: x.docNo })}
        needReason={ask !== 'delete'} dateLabel={ask === 'reverse' ? t('gl.reverseOn') : null} dateDefault={ask === 'reverse' ? (x.voucherDate > todayIst() ? x.voucherDate : todayIst()) : ''}
        confirm={ask === 'delete' ? t('jn.delete') : ask === 'reverse' ? t('jn.reverse') : t(`act.${ask}`)} />}
      {x.approve && x.taskId && (
        <div className="mdm-panel no-print" data-testid="gl-decide"><h2>{t('act.decision')}</h2>
          <Field label={t('act.comment')} name="comment" error={error}><textarea name="comment" value={comment} onChange={(ev) => setComment(ev.target.value)} rows={2} style={{ width: '100%', fontSize: '1rem' }} data-testid="gl-comment" /></Field>
          <div className="actions-row"><button type="button" className="btn btn-primary" style={big} disabled={busy} onClick={() => decide('approve')} data-testid="gl-approve">{t('act.approve')}</button><button type="button" className="btn" style={big} disabled={busy} onClick={() => decide('return')} data-testid="gl-return">{t('act.return')}</button><button type="button" className="btn" style={big} disabled={busy} onClick={() => decide('reject')} data-testid="gl-reject">{t('act.reject')}</button></div>
        </div>
      )}
      {hq.data && (
        <div className="table-scroll" data-testid="gl-history"><table className="data-table"><caption>{t('act.history')}</caption><thead><tr><th scope="col">{t('act.when')}</th><th scope="col">{t('act.who')}</th><th scope="col">{t('act.event')}</th><th scope="col">{t('act.comment')}</th></tr></thead>
          <tbody>{[...hq.data.approvals.map((a) => ({ at: a.at, who: a.actor, what: `${a.event}${a.step_code ? ` (${a.step_code})` : ''}`, c: a.comment })), ...hq.data.audit.map((a) => ({ at: a.at, who: a.actor, what: a.action, c: a.reason }))].sort((a, b) => String(a.at).localeCompare(String(b.at))).map((h, i) => <tr key={i}><td>{String(h.at).slice(0, 16).replace('T', ' ')}</td><td>{h.who}</td><td>{h.what}</td><td>{h.c ?? ''}</td></tr>)}</tbody></table></div>
      )}
    </>
  );
}

function Journal({ id }) {
  const t = useT('fin'); const q = useQuery({ queryKey: ['gl', 'journal', id], queryFn: () => gl.journal(id), retry: false }); usePageTitle(t('jn.title'));
  if (q.error?.status === 403) return <NoPermission what={t('jn.title')} permission="fin.journal.view" />;
  if (q.error?.status === 404) return <div data-testid="gl-journal-missing"><EmptyState title={t('gl.missing')} message={t('gl.missingBody')} action={<Link className="btn" to="/finance/journals">{t('jn.title')}</Link>} /></div>;
  if (q.isPending) return <Skeleton label={t('jn.title')} rows={5} />; if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const x = q.data; const row = (k, v) => <tr><th scope="row">{t(k)}</th><td>{v}</td></tr>;
  return (
    <div data-testid="gl-journal" data-status={x.status}>
      <PageHeader id="jn-h" title={<>{x.docNo} <JStatus x={x} /></>} subtitle={x.narration} meta={<><Link to="/finance/journals">{t('jn.title')}</Link> · {t(`vt.${x.voucherType}`)} · {x.voucherDate}{x.period ? ` · ${x.period}` : ''}</>} />
      <KpiRow label={t('jn.total')}><KpiTile label={t('jn.total')} value={money(x.total)} amount={x.total} kind="money" valueTestid="gl-total" /><KpiTile label={t('jn.lines')} value={String(x.lines.length)} /></KpiRow>
      <div className="table-scroll" data-testid="gl-facts"><table className="data-table"><tbody>
        {row('jn.type', t(`vt.${x.voucherType}`))}{row('jn.kind', t(`kind.${x.kind}`))}{x.voucherNo && row('jn.voucher', x.voucherNo)}{row('jn.draftNo', x.draftNo)}{row('jn.madeBy', x.requestedBy ?? '')}
        {x.postedAt && row('jn.postedAt', `${String(x.postedAt).slice(0, 16).replace('T', ' ')} ${t('jn.by', { who: x.postedBy })}`)}
        {x.autoReverseOn && row('jn.autoReverse', x.autoReverseOn)}
        {x.source && row('jn.source', x.source.route ? <Link to={x.source.route}>{x.source.label} {x.source.id}</Link> : `${x.source.label} ${x.source.id}`)}
        {x.reversalOf && row('jn.reversalOf', <Link to={`/finance/journals?id=${x.reversalOf.id}`}>{x.reversalOf.docNo}</Link>)}
        {x.reversedBy && row('jn.reversedBy', <Link to={`/finance/journals?id=${x.reversedBy.id}`}>{x.reversedBy.docNo}</Link>)}
        {x.pendingReversal && row('jn.pendingReversal', <Link to={`/finance/journals?id=${x.pendingReversal.id}`}>{x.pendingReversal.docNo}</Link>)}
      </tbody></table></div>
      <Lines x={x} />
      <Actions x={x} />
    </div>
  );
}

export default function JournalsPage() {
  const t = useT('fin'); usePageTitle(t('jn.title')); const sp = useSearch(); const id = Number(sp.get('id')) || null; const session = useSession();
  if (id) return <section className="fin-masters" aria-labelledby="jn-h"><Journal id={id} /></section>;
  // P641: the search, filters, sort and page follow the address (Back from a journal keeps them); Export only with fin.journal.export, every row the list selects
  return (
    <section className="fin-masters" aria-labelledby="jns-h" data-testid="gl-journals">
      <PageHeader id="jns-h" title={t('jn.title')} subtitle={t('jn.intro')} />
      <ListReport listCode="fin.journals" endpoint="/fin/journals" title={t('jn.title')} session={session.data} address clampPage
        exportPermission="fin.journal.export" exportEndpoint="/ui/lists/fin.journals/export" csvExportEndpoint="/fin/journals/export" rowHref={(r) => `/finance/journals?id=${r.id}`} onOpen={(r) => navigateTo(`/finance/journals?id=${r.id}`)}
        cardFields={['docNo', 'voucherDate', 'narration', 'total', 'status']} statusKey="status" dateKey="voucherDate"
        newAction={{ label: t('jn.new'), permission: 'fin.journal.create', onClick: () => navigateTo('/finance/journal-entry') }}
        empty={{ title: t('jn.emptyTitle'), text: t('jn.emptyBody') }} />
    </section>
  );
}
