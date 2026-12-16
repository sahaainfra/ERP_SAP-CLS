import { useMemo } from 'react';
import { TableTools, SortableTh } from '../../../platform/list/TableTools.jsx';
import { useTableControls } from '../../../platform/list/useTableControls.js';

// Only for complete collections. Keep captions, row headers and action cells
// with their original accessible names while sharing the list controls.
export default function CollectionTable({ rows, fields, t, title, actions, className = 'grid',
  wrapClass = '', labelledBy, testId, children }) {
  const columns = useMemo(() => fields.map(({ label, labelKeys, ...field }) => ({
    ...field, label: t(label),
    ...(labelKeys && { labels: Object.fromEntries(Object.entries(labelKeys).map(([value, key]) => [value, t(key)])) }),
  })), [fields, t]);
  const controls = useTableControls(rows, columns);
  return <TableTools controls={controls} title={title}>
    <div className={`table-wrap ${wrapClass}`} role="region" aria-label={title} tabIndex={0}>
      <table className={`plain-grid ${className}`} data-testid={testId} aria-labelledby={labelledBy}>
        <caption className="sr-only">{title}</caption>
        <thead><tr>
          {controls.columns.map(column => <SortableTh key={column.key} column={column} controls={controls} />)}
          {actions && <th scope="col"><span className="sr-only">{actions}</span></th>}
        </tr></thead>
        <tbody>{controls.rows.map(children)}</tbody>
      </table>
    </div>
  </TableTools>;
}
