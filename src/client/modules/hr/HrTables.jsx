import { SortableTh, TableTools } from '../../platform/list/TableTools.jsx';
import { useTableControls } from '../../platform/list/useTableControls.js';

// Keep captions and calendar day headers intact. Day cells are actions, not
// independent sortable fields. Only the person and period totals take part.
export function RegisterTable({ rows, columns, title, children, days, caption, testId, phoneCards, summary }) {
  const controls = useTableControls(rows, columns);
  const [first, ...rest] = controls.columns;
  return (
    <TableTools controls={controls} title={title}>
      {phoneCards?.(controls.rows)}
      <div className={days ? 'table-wrap att-register' : 'table-wrap'} tabIndex={0} role="region" aria-label={title} data-no-cards={phoneCards ? '' : undefined}>
        <table className="grid plain-grid" data-testid={testId}>
          {caption && <caption className="sr-only">{caption}</caption>}
          <thead><tr>
            <SortableTh column={first} controls={controls} />
            {days}
            {rest.map(column => <SortableTh key={column.key} column={column} controls={controls} />)}
          </tr></thead>
          <tbody>{controls.rows.map(children)}{summary}</tbody>
        </table>
      </div>
    </TableTools>
  );
}

// Sort by the same status sequence used by the page and translate filter chips.
export function statusOptions(tones, label) {
  const order = Object.keys(tones);
  return { type: 'status', order, labels: Object.fromEntries(order.map(code => [code, label(code)])) };
}
