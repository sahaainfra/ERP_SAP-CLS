import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import { Field, errorInfo } from '../core/pages/ui.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { fmtDate, ctr, CTR_TONE } from './api.js';

// Pieces the contract pages share: the runner of a call, the loader of one record, and the bar of an approval document (send, withdraw, cancel, amend, print, decide) with its history.
export function useRunner() {
  const qc = useQueryClient(); const [error, setError] = useState(null); const [note, setNote] = useState(null); const [busy, setBusy] = useState(false);
  const run = async (fn, done) => { setError(null); setNote(null); setBusy(true); try { const x = await fn(); if (done) setNote(done); qc.invalidateQueries({ queryKey: ['ctr'] }); qc.invalidateQueries({ queryKey: ['list'] }); return x; } catch (e) { setError(e?.errors?.length ? { form: e.message, fields: Object.fromEntries(e.errors.map((x) => [x.field, x.message])) } : errorInfo(e)); return null; } finally { setBusy(false); } };
  return { error, setError, note, setNote, busy, run };
}
/** Loads one record; shows the states a page must show. */
export function useRecord(kind, id, what, permission) {
  const q = useQuery({ queryKey: ['ctr', kind, id], queryFn: () => ctr.one(kind, id), retry: false, enabled: Boolean(id) });
  const guard = q.error?.status === 403 || q.error?.status === 404 ? <NoPermission what={what} permission={permission} /> : q.isPending ? <Skeleton label={what} rows={4} /> : q.isError ? <ErrorState error={q.error} onRetry={q.refetch} /> : null;
  return { q, guard };
}
export function Status({ x, ns = 'st' }) { const t = useT('ctr'); return <StatusBadge status={CTR_TONE[x.status]} label={t(`${ns}.${x.status}`)} />; }
/** Whether the signed-in person holds a permission (the session lists them as an array or a map). Hides actions the server would refuse. */
export const holds = (session, permission) => { const ps = session?.data?.permissions ?? []; return Array.isArray(ps) ? ps.includes(permission) : Boolean(ps[permission]); };
/** Writes the page's own filters into the address without a new history entry, so a reload, a shared link or Back from a record keeps them. */
export function keepInAddress(values) { const p = new URLSearchParams(window.location.search); for (const [k, v] of Object.entries(values)) { if (v === '' || v == null || v === false) p.delete(k); else p.set(k, v === true ? '1' : String(v)); } const s = p.toString(); const url = `${window.location.pathname}${s ? `?${s}` : ''}`; if (url !== `${window.location.pathname}${window.location.search}`) window.history.replaceState(window.history.state, '', url); }
export const sel = { minHeight: 'var(--erp-target-min)' }; export const big = { minHeight: 'var(--erp-target-large)', fontSize: '1rem' };
export const today = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
export function ErrorLine({ error, id }) { return error?.form ? <p className="field-error" role="alert" data-testid={id}>{error.form}{error.fields ? ` ${Object.values(error.fields).join('; ')}` : ''}</p> : null; }
/** The actions of an approval document: what the server says the person can do, the decision panel for an approver, and the history. */
export function DocBar({ kind, x, printName, extra = null }) {
  const t = useT('ctr'); const { error, setError, note, busy, run } = useRunner(); const [comment, setComment] = useState(''); const can = x.can ?? {};
  const hq = useQuery({ queryKey: ['ctr', kind, 'history', x.id, x.status], queryFn: () => ctr.history(kind, x.id), retry: false });
  const [asking, setAsking] = useState(null); const DONE = { withdraw: 'withdrawn', cancel: 'cancelled', amend: 'amended' };
  const why = async (action, reason) => { if (await run(() => ctr.act(kind, x.id, action, { reason }), t(DONE[action]))) setAsking(null); };
  const ask = (action) => <button type="button" className="btn" disabled={busy} aria-expanded={asking === action} onClick={() => setAsking(asking === action ? null : action)} data-testid={`ctr-${action}`}>{t(action)}</button>;
  const decide = (action) => { if (action !== 'approve' && comment.trim().length < 5) { setError({ form: t('sayWhy') }); return; } run(() => ctr.decide(x.taskId, action, comment.trim() || null), t(`done.${action}`)); };
  return (
    <>
      <ErrorLine error={error} id="ctr-error" />{note && <p className="mdm-banner" role="status" data-testid="ctr-note">{note}</p>}
      <div className="actions-row no-print">
        {can.submit && <button type="button" className="btn btn-primary" style={{ minHeight: 'var(--erp-target-large)' }} disabled={busy} onClick={() => run(() => ctr.act(kind, x.id, 'submit'), t('submitted'))} data-testid="ctr-submit">{t('sendForApproval')}</button>}
        {can.withdraw && ask('withdraw')}
        {can.cancel && ask('cancel')}
        {can.amend && ask('amend')}
        {can.print && printName && <button type="button" className="btn" onClick={() => { setError(null); ctr.exportFile(`${kind}/${x.id}/print`, printName).catch(() => setError({ form: t('exportFailed') })); }} data-testid="ctr-print">{t('print')}</button>}
        {extra}
      </div>
      {asking && can[asking] && <Ask key={asking} label={t('why')} ok={t(asking)} min={5} tooShort={t('sayWhy')} testid={`ctr-${asking}-ask`} busy={busy} onClose={() => { const a = asking; setAsking(null); globalThis.requestAnimationFrame?.(() => document.querySelector(`[data-testid="ctr-${a}"]`)?.focus()); }} onDone={(reason) => why(asking, reason)} />}
      {x.approve && x.taskId && (
        <div className="mdm-panel no-print" data-testid="ctr-decide"><h2>{t('decision')}</h2>
          <label>{t('comment')}<textarea value={comment} onChange={(ev) => setComment(ev.target.value)} rows={2} style={{ width: '100%' }} data-testid="ctr-comment" /></label>
          <div className="actions-row"><button type="button" className="btn btn-primary" style={{ minHeight: 'var(--erp-target-large)' }} disabled={busy} onClick={() => decide('approve')} data-testid="ctr-approve">{t('approve')}</button><button type="button" className="btn" style={{ minHeight: 'var(--erp-target-large)' }} disabled={busy} onClick={() => decide('return')} data-testid="ctr-return">{t('returnIt')}</button><button type="button" className="btn" style={{ minHeight: 'var(--erp-target-large)' }} disabled={busy} onClick={() => decide('reject')} data-testid="ctr-reject">{t('reject')}</button></div>
        </div>
      )}
      {hq.data && (
        <div className="table-scroll" data-testid="ctr-history"><table className="data-table"><caption>{t('approvals')}</caption><thead><tr><th>{t('when')}</th><th>{t('who')}</th><th>{t('event')}</th><th>{t('comment')}</th></tr></thead>
          <tbody>{[...hq.data.approvals.map((a) => ({ at: a.at, who: a.actor, what: `${a.event}${a.step_code ? ` (${a.step_code})` : ''}`, c: a.comment })), ...hq.data.audit.map((a) => ({ at: a.at, who: a.actor, what: a.action, c: a.reason }))].sort((a, b) => String(a.at).localeCompare(String(b.at))).map((h, i) => <tr key={i}><td>{fmtDate(h.at)}</td><td>{h.who}</td><td>{h.what}</td><td>{h.c ?? ''}</td></tr>)}</tbody></table></div>
      )}
    </>
  );
}
/** The project and site choosers every contract form starts with (the sites follow the project). */
export function ProjectSite({ o, v, set, error, siteOptional = false }) {
  const t = useT('ctr'); const sites = (o?.sites ?? []).filter((s) => String(s.projectId) === String(v.projectId));
  return (
    <>
      <Field label={t('project')} name="projectId" error={error}><select value={v.projectId} onChange={(e) => set({ ...v, projectId: e.target.value, siteId: '' })} style={big} data-testid="ctr-project"><option value="">—</option>{(o?.projects ?? []).map((p) => <option key={p.id} value={p.id}>{p.code} {p.name}</option>)}</select></Field>
      <Field label={t('site')} name="siteId" error={error}><select value={v.siteId} onChange={(e) => set({ ...v, siteId: e.target.value })} style={big} data-testid="ctr-site">{siteOptional && <option value="">—</option>}{!siteOptional && <option value="">—</option>}{sites.map((s) => <option key={s.id} value={s.id}>{s.code} {s.name}</option>)}</select></Field>
    </>
  );
}
/**
 * A one-field question asked in the page instead of the browser's prompt: labelled, takes the focus, keyboard reachable and usable on a phone.
 * The answer is checked on OK: under `min` characters it names `tooShort` on the field, or `check(answer)` returns the message to name
 * (null when the answer is fine). The answer stays in the field when it is refused, by the check or by the server.
 * `type`, `initial` and `inputMode` ask for a number with a starting value, such as an amount.
 */
export function Ask({ label, ok, testid, busy, onDone, onClose, min = 1, tooShort = null, check = null, type = 'text', initial = '', inputMode = undefined }) {
  const t = useT('ctr'); const [v, setV] = useState(initial); const [problem, setProblem] = useState(null); const name = `${testid}-value`;
  const test = (val) => (check ? check(val) : val.length < min ? (tooShort ?? '') : null);
  return (
    <form className="mdm-panel no-print" data-testid={testid} noValidate onSubmit={(e) => { e.preventDefault(); const val = v.trim(); const p = test(val); if (p !== null) { setProblem(p); e.currentTarget.querySelector('input')?.focus(); return; } onDone(val); }}>
      <Field label={label} name={name} error={problem ? { fields: { [name]: problem } } : null}><input type={type} inputMode={inputMode} step={type === 'number' ? 'any' : undefined} value={v} onChange={(e) => { setV(e.target.value); if (problem !== null && test(e.target.value.trim()) === null) setProblem(null); }} style={big} required minLength={type === 'text' ? min : undefined} autoFocus data-testid={name} /></Field>
      <div className="actions-row"><button className="btn btn-primary" style={big} disabled={busy || !v.trim()} data-testid={`${testid}-ok`}>{ok}</button><button type="button" className="btn" style={big} onClick={onClose}>{t('p.notNow')}</button></div>
    </form>
  );
}
/** Puts the focus back on the button that opened a question (marked data-ask="key") once the question has closed. */
export const backTo = (key) => globalThis.requestAnimationFrame?.(() => document.querySelector(`[data-ask="${key}"]`)?.focus());
/** A number the server takes, from an answer in a field: finite, or null. */
export const numberOf = (s) => (s === '' || !Number.isFinite(Number(s)) ? null : Number(s));
/** Puts the checks of a form in the page's error line and on each field, and moves the focus to the first field to fix; true when all pass. */
export function checked(setError, form, summary, problems) {
  const fields = Object.fromEntries(Object.entries(problems).filter(([, m]) => m)); const n = Object.keys(fields).length; if (!n) return true;
  setError({ form: summary(n), fields }); const first = form?.querySelector(`[name="${Object.keys(fields)[0]}"]`); first?.focus(); return false;
}
