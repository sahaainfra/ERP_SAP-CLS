import './pay.css';
import Truncate from '../../platform/design/Truncate.jsx';
import { useState } from 'react';
import { useT } from '../../platform/i18n/index.js';
import { useSession } from '../core/api/index.js';
import { EmptyState } from '../../platform/feedback/states.jsx';
import { Link } from '../core/pages/ui.jsx';
import { guardOf as guard } from '../fin/pageParts.jsx';
import { file } from './api.js';

// P685–P690: the parts the payroll set-up, run and register pages share.
//  - what the signed-in person may do (a page offers an action only to who may use it; the server checks again);
//  - a file made on the server (CSV, PDF): the button says it is working and a failure is said on the page, not in a pop-up;
//  - the state of a query, where a record that does not exist says so with the way back (only a refusal is No permission);
//  - P696–P700: a state the server answers 422 (a run not yet approved, an account not linked to an employee) is said as such, not as a fault to retry.

/** The permissions of the signed-in person: `may('pay.run.print')`. */
export function usePerms() { const s = useSession(); return (p) => Boolean(s.data?.permissions?.includes(p)); }

/** A file of the payroll API: `get(path, name)` downloads it; `busy` while it is made; `failed` says it could not be made. */
export function useFile() {
  const t = useT('ps'); const [busy, setBusy] = useState(null); const [failed, setFailed] = useState(null);
  const get = async (path, name) => { setBusy(path); setFailed(null); try { await file(path, name); } catch { setFailed(t('ps.fileFailed')); } finally { setBusy(null); } };
  return { busy, failed, get };
}
export function FileButton({ f, path, name, label, testid }) {
  const t = useT('ps'); const mine = f.busy === path;
  return <button type="button" className="btn" disabled={Boolean(f.busy)} aria-busy={mine || undefined} onClick={() => f.get(path, name)} data-testid={testid}><Truncate text={mine ? t('ps.making') : label} /></button>;
}
export function FileError({ f, testid }) { return f.failed ? <p className="field-error" role="alert" data-testid={testid}>{f.failed}</p> : null; }

/** guardOf of the finance pages; `missing` ({ title, body, to, back }) is said for a record that does not exist (test id `pay-missing`). */
export const guardOf = (q, what, permission, missing) => guard(q, what, permission, missing && { testid: 'pay-missing', ...missing });

/** The server's field messages for `params.slabs`, `components.2.value`, …: shown at the field that holds them (`params`, `components`). */
export const fold = (error, map) => (error?.fields ? { ...error, fields: Object.fromEntries(Object.entries(error.fields).map(([k, v]) => [map(k), v])) } : error);

/** A query the server answers 422 (a state, not a fault): its message under `title`, with the way back when given (test id `pay-unavailable`). */
export const unavailableOf = (q, title, back) => (q.error?.status === 422 ? <div data-testid="pay-unavailable"><EmptyState title={title} message={q.error.message} action={back ? <Link className="btn" to={back.to}>{back.label}</Link> : null} /></div> : null);
