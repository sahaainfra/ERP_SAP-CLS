import { whenIST } from './hrAddress.js';

// P241-P250: the approvals and the audit trail of a record in one list, oldest first, each moment in India time.
/** @param {{ data: { approvals: Array<{ at: string, event: string, actor: string, comment?: string }>, audit: Array<{ at: string, action: string, by: string, reason?: string }> } | undefined, title: string, testid: string }} props */
export default function HistoryList({ data, title, testid }) {
  if (!data || (data.approvals.length === 0 && data.audit.length === 0)) return null;
  const rows = [...data.approvals.map((a) => ({ at: a.at, text: `${a.event} · ${a.actor}${a.comment ? `: ${a.comment}` : ''}` })), ...data.audit.map((a) => ({ at: a.at, text: `${a.action} · ${a.by}${a.reason ? `: ${a.reason}` : ''}` }))]
    .sort((x, y) => String(x.at).localeCompare(String(y.at)));
  return (
    <>
      <h2>{title}</h2>
      <ul className="mdm-list" data-testid={testid}>{rows.map((x, i) => <li key={i}><span className="muted small">{whenIST(x.at)}</span> {x.text}</li>)}</ul>
    </>
  );
}
