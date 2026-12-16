import Truncate from '../../platform/design/Truncate.jsx';
import { useEffect, useRef } from 'react';
import { errorInfo } from '../core/pages/ui.jsx';
import './masters.css';

// P638–P640: pieces shared by the chart of accounts, the account and the cost codes pages (part 06.05).

/** The server's answer as the forms show it, with the HTTP status (a 409 offers to reload the record; the values typed are kept). */
export const failure = (err) => ({ ...errorInfo(err), status: err?.status ?? null });

/** The fields of a form that are empty or wrong, checked before it is sent: the summary lists them and the first takes the focus. */
export function check(setError, problems, summary) {
  const fields = Object.fromEntries(Object.entries(problems).filter(([, m]) => m));
  const n = Object.keys(fields).length;
  if (n) setError({ form: summary(n), fields, status: null });
  return n === 0;
}

/**
 * The error summary of a form: what went wrong, then each field's message as a link that moves to the field. It takes the focus when it
 * appears so a keyboard or screen reader user hears it; `action` is an extra control (Reload, after a conflict).
 */
export function FormErrors({ error, labels = {}, testid, action = null }) {
  const box = useRef(null);
  useEffect(() => { if (error) box.current?.focus(); }, [error]);
  const fields = Object.entries(error?.fields ?? {}).filter(([, m]) => m);
  if (!error?.form && fields.length === 0) return null;
  const go = (name) => (e) => { e.preventDefault(); (box.current?.closest('form') ?? document).querySelector(`[name="${name}"], [id="${name}"]`)?.focus(); };
  return (
    <div className="fin-error-summary" role="alert" tabIndex={-1} ref={box} data-testid={testid}>
      {error.form && <p>{error.form}</p>}
      {fields.length > 0 && <ul>{fields.map(([name, message]) => <li key={name}><a href={`#${name}`} onClick={go(name)}>{labels[name] ? `${labels[name]}: ` : ''}{message}</a></li>)}</ul>}
      {action}
    </div>
  );
}

/** Writes the page's own state into the address without a new history entry, so a reload, a shared link or Back keeps it. */
export function keepInAddress(values) {
  const p = new URLSearchParams(window.location.search);
  for (const [k, v] of Object.entries(values)) { if (v === '' || v == null) p.delete(k); else p.set(k, String(v)); }
  const s = p.toString(); const url = `${window.location.pathname}${s ? `?${s}` : ''}`;
  if (url !== `${window.location.pathname}${window.location.search}`) window.history.replaceState(window.history.state, '', url);
}

/** The tab list of a page: each tab names the panel it shows, the panel is named by its tab; Left and Right move between the tabs. */
export function Tabs({ tabs, value, onChange, label, prefix }) {
  const keys = tabs.map(([k]) => k);
  const move = (e) => {
    const i = keys.indexOf(value); const next = e.key === 'ArrowRight' ? keys[(i + 1) % keys.length] : e.key === 'ArrowLeft' ? keys[(i - 1 + keys.length) % keys.length] : e.key === 'Home' ? keys[0] : e.key === 'End' ? keys.at(-1) : null;
    if (!next) return; e.preventDefault(); onChange(next); requestAnimationFrame(() => document.getElementById(`${prefix}-tab-${next}`)?.focus());
  };
  return (
    <div className="seg" role="tablist" aria-label={label} onKeyDown={move}>
      {tabs.map(([k, l]) => <button key={k} id={`${prefix}-tab-${k}`} type="button" role="tab" aria-selected={value === k} aria-controls={`${prefix}-panel`} tabIndex={value === k ? 0 : -1} className={`btn btn-small ${value === k ? 'btn-primary' : ''}`} onClick={() => onChange(k)} data-testid={`${prefix}-tab-${k}`}><Truncate text={l} /></button>)}
    </div>
  );
}
