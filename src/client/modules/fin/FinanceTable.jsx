import { useMemo } from 'react';
import { useT } from '../../platform/i18n/index.js';
import { SortableTh, TableTools } from '../../platform/list/TableTools.jsx';
import { useTableControls } from '../../platform/list/useTableControls.js';
import './masters.css';

// Only for complete, read-only collections. Keep editable rows and running
// balances in their source order. Accounting totals always describe the report.
export default function FinanceTable({ title, rows, columns, newest, caption, captionId, testId, footer, children }) {
  const t = useT('fin');
  const ordered = useMemo(() => {
    if (!newest) return rows;
    const date = columns.find(column => column.key === newest);
    const amount = columns.find(column => column.type === 'money');
    const read = (row, column) => column.value ? column.value(row) : row[column.key];
    // ISO dates sort lexically. Keep the report order for equal date and amount.
    return [...rows].sort((a, b) => {
      const byDate = String(read(b, date) ?? '').localeCompare(String(read(a, date) ?? ''));
      if (byDate || !amount) return byDate;
      return Number(read(b, amount) ?? 0) - Number(read(a, amount) ?? 0);
    });
  }, [rows, columns, newest]);
  const controls = useTableControls(ordered, columns);
  const partial = controls.rows.length !== rows.length;
  return (
    <TableTools title={title} controls={controls}>
      {footer && partial && <p className="muted small" role="status">{t('table.reportTotals')}</p>}
      <div className="table-scroll table-wrap" role="region" tabIndex={0}
        aria-label={captionId ? undefined : title} aria-labelledby={captionId} data-testid={testId}>
        <table className="plain-grid data-table gl-figures" aria-label={caption ? undefined : title}>
          {caption && <caption id={captionId}>{caption}</caption>}
          <thead><tr>{controls.columns.map(column => (
            <SortableTh key={column.key} column={column} controls={controls} />
          ))}</tr></thead>
          <tbody>{controls.rows.map(children)}</tbody>
          {footer}
        </table>
      </div>
    </TableTools>
  );
}
