import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import { Field, Link, errorInfo } from '../core/pages/ui.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { bill, fmtDate, BILL_TONE } from './api.js';

// Pieces the billing pages share: the runner of a call, the loader of one record, and the bar of an approval document with its history.
export function useRunner() {
  const qc = useQueryClient(); const [error, setError] = useState(null); const [note, setNote] = useState(null); const [busy, setBusy] = useState(false);
  const run = async (fn, done) => { setError(null); setNote(null); setBusy(true); try { const x = await fn(); if (done) setNote(done); qc.invalidateQueries({ queryKey: ['bill'] }); qc.invalidateQueries({ queryKey: ['list'] }); return x; } catch (e) { setError(e?.errors?.length ? { form: e.message, fields: Object.fromEntries(e.errors.map((x) => [x.field, x.message])) } : errorInfo(e)); return null; } finally { setBusy(false); } };
  return { error, setError, note, setNote, busy, run };
}
export function useRecord(kind, id, what, permission) {
  const q = useQuery({ queryKey: ['bill', kind, id], queryFn: () => bill.one(kind, id), retry: false, enabled: Boolean(id) });
  const guard = q.error?.status === 403 || q.error?.status === 404 ? <NoPermission what={what} permission={permission} /> : q.isPending ? <Skeleton label={what} rows={4} /> : q.isError ? <ErrorState error={q.error} onRetry={q.refetch} /> : null;
  return { q, guard };
}
export function Status({ x }) { const t = useT('bill'); return <StatusBadge status={BILL_TONE[x.status]} label={t(`st.${x.status}`)} />; }
export const big = { minHeight: 'var(--erp-target-large)', fontSize: '1rem' };
export function ErrorLine({ error, id }) { return error?.form ? <p className="field-error" role="alert" data-testid={id}>{error.form}{error.fields ? ` ${Object.values(error.fields).join('; ')}` : ''}</p> : null; }
export function DocBar({ kind, x, printName, extra = null }) {
  const t = useT('bill'); const { error, setError, note, busy, run } = useRunner(); const [comment, setComment] = useState(''); const can = x.can ?? {};
  const hq = useQuery({ queryKey: ['bill', kind, 'history', x.id, x.status], queryFn: () => bill.history(kind, x.id), retry: false });
  // withdraw and cancel ask for the reason in the page (not the browser's prompt): labelled, kept when the server refuses, and closed by "Not now"
  const [asking, setAsking] = useState(null); const DONE = { withdraw: 'withdrawn', cancel: 'cancelled' };
  const why = async (action, reason) => { if (await run(() => bill.act(kind, x.id, action, { reason }), t(DONE[action]))) setAsking(null); };
  const ask = (action) => <button type="button" className="btn" style={big} disabled={busy} aria-expanded={asking === action} onClick={() => setAsking(asking === action ? null : action)} data-testid={`bill-${action}`}>{t(action)}</button>;
  const close = () => { const a = asking; setAsking(null); globalThis.requestAnimationFrame?.(() => document.querySelector(`[data-testid="bill-${a}"]`)?.focus()); };
  const decide = (action) => { if (action !== 'approve' && comment.trim().length < 5) { setError({ form: t('sayWhy') }); return; } run(() => bill.decide(x.taskId, action, comment.trim() || null), t(`done.${action}`)); };
  return (
    <>
      <ErrorLine error={error} id="bill-error" />{note && <p className="mdm-banner" role="status" data-testid="bill-note">{note}</p>}
      <div className="actions-row no-print">
        {can.submit && <button type="button" className="btn btn-primary" style={big} disabled={busy} onClick={() => run(() => bill.act(kind, x.id, 'submit'), t('submitted'))} data-testid="bill-submit">{t('sendForApproval')}</button>}
        {can.withdraw && ask('withdraw')}
        {can.cancel && ask('cancel')}
        {can.print && printName && <button type="button" className="btn" style={big} onClick={() => { setError(null); bill.exportFile(`${kind}/${x.id}/print`, printName).catch(() => setError({ form: t('exportFailed') })); }} data-testid="bill-print">{t('print')}</button>}
        {extra}
      </div>
      {asking && can[asking] && <Ask key={asking} label={t('why')} ok={t(asking)} min={5} tooShort={t('sayWhy')} testid={`bill-${asking}-ask`} busy={busy} onClose={close} onDone={(reason) => why(asking, reason)} />}
      {x.approve && x.taskId && (
        <div className="mdm-panel no-print" data-testid="bill-decide"><h2>{t('decision')}</h2>
          <label>{t('comment')}<textarea value={comment} onChange={(ev) => setComment(ev.target.value)} rows={2} style={{ width: '100%' }} data-testid="bill-comment" /></label>
          <div className="actions-row"><button type="button" className="btn btn-primary" style={big} disabled={busy} onClick={() => decide('approve')} data-testid="bill-approve">{t('approve')}</button><button type="button" className="btn" style={big} disabled={busy} onClick={() => decide('return')} data-testid="bill-return">{t('returnIt')}</button><button type="button" className="btn" style={big} disabled={busy} onClick={() => decide('reject')} data-testid="bill-reject">{t('reject')}</button></div>
        </div>
      )}
      {hq.data && (
        <div className="table-scroll" data-testid="bill-history"><table className="data-table"><caption>{t('approvals')}</caption><thead><tr><th>{t('when')}</th><th>{t('who')}</th><th>{t('event')}</th><th>{t('comment')}</th></tr></thead>
          <tbody>{[...hq.data.approvals.map((a) => ({ at: a.at, who: a.actor, what: `${a.event}${a.step_code ? ` (${a.step_code})` : ''}`, c: a.comment })), ...hq.data.audit.map((a) => ({ at: a.at, who: a.actor, what: a.action, c: a.reason }))].sort((a, b) => String(a.at).localeCompare(String(b.at))).map((h, i) => <tr key={i}><td>{fmtDate(h.at)}</td><td>{h.who}</td><td>{h.what}</td><td>{h.c ?? ''}</td></tr>)}</tbody></table></div>
      )}
    </>
  );
}
/** A one-field question asked in the page instead of the browser's prompt: labelled, keyboard reachable and usable on a phone. */
export function Ask({ label, ok, testid, busy, onDone, onClose, min = 1, tooShort = null }) {
  const t = useT('bill'); const [v, setV] = useState(''); const [short, setShort] = useState(false); const name = `${testid}-value`;
  return (
    <form className="mdm-panel no-print" data-testid={testid} noValidate onSubmit={(e) => { e.preventDefault(); const val = v.trim(); if (val.length < min) { setShort(true); e.currentTarget.querySelector('input')?.focus(); return; } onDone(val); }}>
      <Field label={label} name={name} error={short && tooShort ? { fields: { [name]: tooShort } } : null}><input value={v} onChange={(e) => { setV(e.target.value); if (short && e.target.value.trim().length >= min) setShort(false); }} style={big} required minLength={min} autoFocus data-testid={name} /></Field>
      <div className="actions-row"><button className="btn btn-primary" style={big} disabled={busy || !v.trim()} data-testid={`${testid}-ok`}>{ok}</button><button type="button" className="btn" style={big} onClick={onClose}>{t('notNow')}</button></div>
    </form>
  );
}
/** Puts the checks of a form in the page's error line and on each field, and moves the focus to the first field to fix; true when all pass. */
export function checked(setError, form, summary, problems) {
  const fields = Object.fromEntries(Object.entries(problems).filter(([, m]) => m)); const n = Object.keys(fields).length; if (!n) return true;
  setError({ form: summary(n), fields }); const first = form?.querySelector(`[name="${Object.keys(fields)[0]}"]`); first?.focus(); return false;
}
/** Whether the signed-in person holds a permission (the session lists them as an array or a map). */
export const holds = (session, permission) => { const ps = session?.data?.permissions ?? []; return Array.isArray(ps) ? ps.includes(permission) : Boolean(ps[permission]); };
/** Writes the page's own filters into the address without a new history entry, so a reload, a shared link or Back keeps them. */
export function keepInAddress(values) { const p = new URLSearchParams(window.location.search); for (const [k, v] of Object.entries(values)) { if (v === '' || v == null || v === false) p.delete(k); else p.set(k, v === true ? '1' : String(v)); } const s = p.toString(); const url = `${window.location.pathname}${s ? `?${s}` : ''}`; if (url !== `${window.location.pathname}${window.location.search}`) window.history.replaceState(window.history.state, '', url); }
/** A record that is not there, or not in the person's projects: said as such with the way back to its list, not as a missing permission. */
export function Missing({ title, body, to, back, testid }) { return <div className="empty-state" data-testid={testid}><h2>{title}</h2><p>{body}</p><Link to={to}>{back}</Link></div>; }
