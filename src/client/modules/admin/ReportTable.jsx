import { TableTools, SortableTh } from '../../platform/list/TableTools.jsx';
import { useTableControls } from '../../platform/list/useTableControls.js';
import { Scroll } from './adminParts.jsx';

// Only complete reports. Keep the chart's table id and caption, and never
// present an unfiltered report total underneath a subset of the rows.
export default function ReportTable({ title, caption, rows, columns, children, summary, className = 'data-table', ...props }) {
  const controls = useTableControls(rows, columns);
  return <TableTools title={title} controls={controls}>
    <Scroll label={title}>
      <table className={`plain-grid ${className}`} {...props}>
        <caption className={caption ? 'muted small' : 'sr-only'}>{caption ?? title}</caption>
        <thead><tr>{controls.columns.map(column => <SortableTh key={column.key} column={column} controls={controls} />)}</tr></thead>
        <tbody>{controls.rows.map(children)}</tbody>
        {controls.rows.length === rows.length && summary}
      </table>
    </Scroll>
  </TableTools>;
}
