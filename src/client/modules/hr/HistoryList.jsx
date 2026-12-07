import { whenIST } from './hrAddress.js';

// P241-P250: the approvals and the audit trail of a record in one list, oldest first, each moment in India time.
/** "STEP_SKIPPED" or "approved" as words ("Step skipped", "Approved") when the page has no text for it. */
export const eventWords = (code) => { const w = String(code ?? '').replace(/[_.]+/g, ' ').trim().toLowerCase(); return w.charAt(0).toUpperCase() + w.slice(1); };
/** @param {{ label?: (code: string) => string, data: { approvals: Array<{ at: string, event: string, actor: string, comment?: string }>, audit: Array<{ at: string, action: string, by: string, reason?: string }> } | undefined, title: string, testid: string }} props */
export default function HistoryList({ data, title, testid, label = eventWords }) {
  if (!data || (data.approvals.length === 0 && data.audit.length === 0)) return null;
  const rows = [...data.approvals.map((a) => ({ at: a.at, text: `${label(a.event)} · ${a.actor}${a.comment ? `: ${a.comment}` : ''}` })), ...data.audit.map((a) => ({ at: a.at, text: `${label(a.action)} · ${a.by}${a.reason ? `: ${a.reason}` : ''}` }))]
    .sort((x, y) => String(x.at).localeCompare(String(y.at)));
  return (
    <>
      <h2>{title}</h2>
      <ul className="mdm-list" data-testid={testid}>{rows.map((x, i) => <li key={i}><span className="muted small">{whenIST(x.at)}</span> {x.text}</li>)}</ul>
    </>
  );
}
