import Truncate from '../../platform/design/Truncate.jsx';
import { useMemo } from 'react';
import PlainTable from '../../platform/list/TableTools.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { formatDateTime, formatINR } from '../../platform/format.js';
import { useT } from '../../platform/i18n/index.js';

// The evidence panel (part 04.03, FR-03): sections that the modules and the approval itself provide, drawn the same way for every document type. Read-only.
const TONE = { success: 'approved', warning: 'returned', error: 'rejected' };
export const show = (v, format, t) => {
  if (v === null || v === undefined || v === '') return t('engTable.unavailable');
  if (format === 'inr') return formatINR(v);
  if (format === 'datetime') return formatDateTime(v);
  if (format === 'percent') return `${v} %`;
  return String(v);
};

export function Flags({ flags }) {
  const t = useT('eng');
  if (!flags?.length) return null;
  return (
    <ul className="srch-meta" aria-label={t('evidence.riskFlags')} data-testid="ev-flags">
      {flags.map((f) => <li key={f.code}><StatusBadge status={f.severity === 'high' ? 'rejected' : 'returned'} label={f.label} /></li>)}
    </ul>
  );
}

// A provider supplies a fixed evidence snapshot with its own column formats.
export function EvidenceTable({ data, title, children }) {
  const t = useT('eng');
  const columns = useMemo(() => data.columns.map(({ key, label, format }) => ({
    key, label: label || t('engTable.change'),
    type: ({ inr: 'money', datetime: 'date', percent: 'number' })[format] ?? 'text',
  })), [data.columns, t]);
  return <PlainTable title={title} rows={data.rows} columns={columns}>{children}</PlainTable>;
}

function Section({ s }) {
  const t = useT('eng');
  return (
    <section aria-labelledby={`ev-${s.code}`} className="card" data-testid={`ev-${s.code}`}>
      <h3 id={`ev-${s.code}`}>{s.title}</h3>
      {s.kind === 'metrics' && (
        <dl className="kv">
          {s.items.map((it, i) => (
            <div key={i}><dt><Truncate text={it.label} lines={2} /></dt><dd>{it.masked ? <span aria-label={t('evidence.hiddenForYourRole')}>•••</span> : (it.tone ? <StatusBadge status={TONE[it.tone] ?? 'draft'} label={show(it.value, it.format, t)} /> : show(it.value, it.format, t))}{it.note && <span className="muted small"> {it.note}</span>}</dd></div>
          ))}
        </dl>
      )}
      {s.kind === 'table' && (s.rows.length === 0 ? <p className="muted">{s.empty ?? t('evidence.nothingToShow')}</p> : (
        <EvidenceTable title={s.title} data={s}>
          {(r, i) => <tr key={i}>{s.columns.map((c, j) => (j === 0 ? <th scope="row" key={c.key} data-label={c.label}>{show(r[c.key], c.format, t)}</th> : <td key={c.key} data-label={c.label} className={c.format === 'inr' ? 'num' : undefined}>{show(r[c.key], c.format, t)}</td>))}</tr>}
        </EvidenceTable>
      ))}
      {s.kind === 'list' && <ul className="lp-list">{s.items.map((it, i) => <li key={i}><strong><Truncate text={it.label} /></strong> {it.detail}</li>)}</ul>}
    </section>
  );
}

export default function Evidence({ data }) {
  const t = useT('eng');
  return (
    <div data-testid="evidence">
      <p className="muted small">{t('evidence.readWhenYouOpened', { computedAt: formatDateTime(data.computedAt) })}</p>
      {data.emptyMessage && <p className="notice" role="note" data-testid="ev-empty">{data.emptyMessage}</p>}
      {data.unavailable.map((u, i) => <p key={i} role="alert" className="error">{u.message}</p>)}
      {data.sections.map((s) => <Section key={s.code} s={s} />)}
    </div>
  );
}
