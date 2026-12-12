import { useEffect, useRef, useState } from 'react';
import { useT } from '../../platform/i18n/index.js';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link } from '../core/pages/ui.jsx';
import { gl } from './api.js';
import { refocus } from './JournalsPage.jsx';
import { FormErrors, check, keepInAddress } from './masterParts.jsx';

// P666–P670: the parts the asset, revenue recognition, project accounts and cost forecast pages share: the dates of India, the checks of a month, a financial
// year and an amount, a record that is missing (said with the way back; only a refusal is No permission), tabs that follow the keyboard, the rows of a record,
// a form that takes the focus and gives it back, and a month or a year kept in the address.
export const can = (session, p) => Boolean(session?.permissions?.includes(p));
export const istToday = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
export const lastMonth = () => { const d = new Date(`${istToday().slice(0, 7)}-01T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() - 1); return d.toISOString().slice(0, 7); };
export const fyNow = () => { const t = istToday(); const y = Number(t.slice(0, 4)); const s = Number(t.slice(5, 7)) >= 4 ? y : y - 1; return `${s}-${String((s + 1) % 100).padStart(2, '0')}`; };
export const fyStartOf = (t) => { const y = Number(t.slice(0, 4)); return `${Number(t.slice(5, 7)) >= 4 ? y : y - 1}-04-01`; };
export const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
export const ISO = /^\d{4}-\d{2}-\d{2}$/;
export const RUPEES = /^\d+(\.\d{1,2})?$/;
export const DECIMAL = /^\d+(\.\d{1,4})?$/;
export const HSN = /^\d{4,8}$/;
export const ID = /^[1-9]\d*$/;
export const monthOk = (v) => MONTH.test(v ?? '') && v <= istToday().slice(0, 7);
export const dateOk = (v) => ISO.test(v ?? '') && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));
export const fyOk = (v) => { const m = /^(\d{4})-(\d{2})$/.exec(v ?? ''); return Boolean(m) && (Number(m[1]) + 1) % 100 === Number(m[2]) && v <= fyNow(); };
export const summary = (tf) => (n) => tf('masters.v.summary', { n });

/** The state of a query: a record that does not exist (404) says so with the way back; only a refusal (403) is a missing right. */
export const guardOf = (q, what, permission, missing) => (q.error?.status === 403 || (q.error?.status === 404 && !missing) ? <NoPermission what={what} permission={permission} />
  : q.error?.status === 404 ? <div data-testid={missing.testid}><EmptyState title={missing.title} message={missing.body} action={missing.action ?? <Link className="btn" to={missing.to}>{missing.back}</Link>} /></div>
    : q.isPending ? <Skeleton label={what} rows={4} /> : q.isError ? <ErrorState error={q.error} onRetry={q.refetch} /> : null);

/** Tabs: Left and Right (and Home, End) move between them; each names the panel it shows (`${prefix}-panel`). The test ids stay `${prefix}-${key}`. */
export function Tabs({ tabs, tab, setTab, label, prefix }) {
  const keys = tabs.map(([k]) => k);
  const move = (e) => { const i = keys.indexOf(tab); const next = e.key === 'ArrowRight' ? keys[(i + 1) % keys.length] : e.key === 'ArrowLeft' ? keys[(i - 1 + keys.length) % keys.length] : e.key === 'Home' ? keys[0] : e.key === 'End' ? keys.at(-1) : null; if (next == null) return; e.preventDefault(); setTab(next); requestAnimationFrame(() => document.getElementById(`${prefix}-${next}`)?.focus()); };
  return <div className="actions-row" role="tablist" aria-label={label} onKeyDown={move}>{tabs.map(([k, l]) => <button key={k} id={`${prefix}-${k}`} type="button" role="tab" aria-selected={tab === k} aria-controls={`${prefix}-panel`} tabIndex={tab === k ? 0 : -1} className={`btn${tab === k ? ' btn-primary' : ''}`} onClick={() => setTab(k)} data-testid={`${prefix}-${k}`}>{l}</button>)}</div>;
}
export const Rows = ({ rows }) => <dl className="gst-kv">{rows.filter(([, v]) => v != null && v !== '').map(([k, v]) => <div key={k} className="gst-kv-row"><dt className="muted">{k}</dt><dd>{v}</dd></div>)}</dl>;

/** The list's own search, filters, sort and page belong to one tab: they are not carried into the next. */
export const clearListAddress = () => { const p = new URLSearchParams(window.location.search); for (const k of [...p.keys()]) if (['q', 'sort', 'page', 'pageSize'].includes(k) || k.startsWith('filter[')) p.delete(k); const s = p.toString(); window.history.replaceState(window.history.state, '', `${window.location.pathname}${s ? `?${s}` : ''}`); };

/** A form that opens takes the focus on its heading; back() gives it to the button that opened it. */
export function useOpened() {
  const head = useRef(null); const opener = useRef(typeof document === 'undefined' ? null : document.activeElement);
  useEffect(() => { head.current?.focus(); }, []);
  return { head, back: () => refocus(opener.current) };
}

/** A value kept in the address: one that is not good is said at its field (by the caller) and the last good one stays in use. */
export function useKept(sp, key, fallback, ok) {
  const [typed, setTyped] = useState(ok(sp.get(key) ?? '') ? sp.get(key) : fallback()); const valid = ok(typed); const [value, setValue] = useState(valid ? typed : fallback());
  useEffect(() => { if (valid) { setValue(typed); keepInAddress({ [key]: typed === fallback() ? '' : typed }); } }, [typed, valid]);
  return { typed, setTyped, valid, value };
}

/** The decision on a record waiting for the viewer (keys `${p}.decision`, `${p}.comment`, ...): returning or rejecting needs a comment, said at its field. */
export function Decide({ x, run, busy, t, p, testid, approveTestid = `${testid}-approve` }) {
  const tf = useT('fin'); const [comment, setComment] = useState(''); const [err, setErr] = useState(null);
  if (!x?.can?.approve || !x.can.taskId) return null;
  const go = (a) => { if (!check(setErr, { comment: a !== 'approve' && comment.trim().length < 5 && t(`${p}.sayWhy`) }, summary(tf))) return; setErr(null); run(() => gl.decide(x.can.taskId, a, comment.trim() || null), t(`${p}.done.${a}`)); };
  return (
    <form className="mdm-panel no-print" onSubmit={(e) => e.preventDefault()} noValidate data-testid={testid}><h2>{t(`${p}.decision`)}</h2>
      <FormErrors error={err} labels={{ comment: t(`${p}.comment`) }} testid={`${testid}-errors`} />
      <Field label={t(`${p}.comment`)} name="comment" error={err}><textarea name="comment" value={comment} onChange={(e) => setComment(e.target.value)} rows={2} maxLength={500} data-testid={`${testid}-comment`} /></Field>
      <div className="actions-row ff-actionbar"><button type="button" className="btn btn-primary" disabled={busy} onClick={() => go('approve')} data-testid={approveTestid}>{t(`${p}.approve`)}</button><button type="button" className="btn" disabled={busy} onClick={() => go('return')} data-testid={`${testid}-return`}>{t(`${p}.return`)}</button><button type="button" className="btn" disabled={busy} onClick={() => go('reject')} data-testid={`${testid}-reject`}>{t(`${p}.reject`)}</button></div>
    </form>
  );
}
