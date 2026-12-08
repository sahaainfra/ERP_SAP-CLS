import { useState } from 'react';
import { FormSummary, whenIST, writeParam } from '../bd/cls.js';

// P391-P400: the pieces the daily reports, site conditions, instruction and progress pages share. What a page shows is kept in the address (a reload, a shared link and Back show the same);
// what a check finds is said in a summary linked to the control; the history of a record is a table with its moments in India time.

/** A page's parameters kept in the address: `defaults` names them and their values when the address has none; `set` writes them back without a new history entry. */
export function useAddressParams(defaults) {
  const [p, setP] = useState(() => {
    const q = new URLSearchParams(window.location.search);
    return Object.fromEntries(Object.entries(defaults).map(([k, v]) => [k, q.get(k) ?? v]));
  });
  const set = (patch) => setP((x) => {
    const next = { ...x, ...patch };
    for (const [k, v] of Object.entries(patch)) writeParam(k, v == null ? '' : String(v), String(defaults[k] ?? ''));
    return next;
  });
  return [p, set];
}

/** What a check found, worded: { form, fields: { key: text } } in the shape of a server answer. */
export const mineOf = (t, found) => ({ form: t('cls.fixFirst'), fields: Object.fromEntries(Object.entries(found).map(([k, v]) => [k, t(`check.${v}`)])) });

/** The summary of a form: each line names its field (`fieldOf[key]` = [control id, label]) and moves to it; a field the page does not know goes to `fallback`. */
export function Summary({ error, fieldOf, fallback, t, testid }) {
  const items = Object.entries(error?.fields ?? {}).map(([k, m]) => [...(fieldOf[k] ?? [fallback, k]), m]);
  return <FormSummary title={error?.form ?? ''} items={items} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid={testid} />;
}

/** The approvals and the audit of a record, oldest first, each moment in India time as the row's header. */
export function HistoryTable({ t, data, testid }) {
  if (!data || (data.approvals.length === 0 && data.audit.length === 0)) return null;
  const rows = [...data.audit.map((a) => ({ at: a.at, who: a.actor, what: a.action, note: a.reason })), ...data.approvals.map((a) => ({ at: a.at, who: a.actor, what: `${a.event}${a.step_code ? ` (${a.step_code})` : ''}`, note: a.comment }))].sort((x, y) => String(x.at).localeCompare(String(y.at)));
  return (
    <div className="table-scroll" role="region" aria-label={t('wa.history')} tabIndex={0}>
      <table className="data-table" data-testid={testid}><caption>{t('wa.history')}</caption>
        <thead><tr><th scope="col">{t('wa.when')}</th><th scope="col">{t('wa.who')}</th><th scope="col">{t('wa.what')}</th><th scope="col">{t('wa.note')}</th></tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i}><th scope="row">{whenIST(r.at)}</th><td>{r.who}</td><td>{r.what}</td><td>{r.note ?? ''}</td></tr>)}</tbody>
      </table>
    </div>
  );
}

/** A table in a labelled region that scrolls on its own on a phone and is reached by the keyboard. */
export const Region = ({ label, children, testid }) => <div className="table-scroll" role="region" aria-label={label} tabIndex={0} data-testid={testid}>{children}</div>;
