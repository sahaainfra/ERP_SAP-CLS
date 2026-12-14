import { useMemo } from 'react';
import { useT } from '../i18n/index.js';
import { EmptyState } from '../feedback/states.jsx';
import Toolbar, { useMedia, useMenuDismiss } from './Toolbar.jsx';
import { menuKeys, SortArrow } from './SortMenu.jsx';
import { nextSort } from './state.js';
import { useTableControls } from './useTableControls.js';
import './list.css';

export function SortableTh({ column, controls }) {
  const { key, label, sortable, type } = column;
  const { sort } = controls.state;
  const direction = sort === key ? 'ascending' : sort === '-' + key ? 'descending' : 'none';
  return <th scope="col" className={['number', 'money'].includes(type) ? 'num' : undefined} aria-sort={sortable ? direction : undefined}>
    {sortable ? <button type="button" className="lr-sort" onClick={() => controls.setSort(nextSort(sort, key))}>
      {label}<SortArrow direction={direction} />
    </button> : label}
  </th>;
}

// Keep the toolbar outside the scrolling table so the menus are not clipped.
export function TableTools({ title, controls, searchLabel, children }) {
  const t = useT('plat');
  const phone = useMedia('(width < 600px)');
  useMenuDismiss();
  const { columns, state, update, rows, total, large, hasMore, showMore, clear, lang } = controls;
  const statusKey = columns.find(c => c.type === 'status' && c.filterable && c.quick)?.key;
  const dateKey = columns.find(c => c.type === 'date' && c.filterable)?.key;
  return <div className="lr plain-table" data-testid="table-tools" onKeyDown={menuKeys}>
    <Toolbar {...{ title, columns, state, update, phone, statusKey, dateKey, searchLabel }}
      defaultSort="" meta={{ total }} local={controls} />
    {total === 0 ? <EmptyState title={t('lr.noResults')} message={t('listReport.changeTheSearchOr')}
      action={Boolean(state.q || state.filters.length) && <button type="button" className="btn" onClick={clear}>{t('lr.clearFilters')}</button>} /> : children}
    {large && total > 0 && <div className="lr-window">
      <span role="status">{t('lr.showing', { count: rows.length.toLocaleString(lang), total: total.toLocaleString(lang) })}</span>
      {hasMore && <button type="button" className="btn" onClick={showMore}>{t('lr.showMore')}</button>}
    </div>}
  </div>;
}

// Standard single-header table. Pages retain their original row markup and actions.
export default function PlainTable({ rows, columns, title, children, actions, testId, footer, searchLabel, className = 'grid' }) {
  const controls = useTableControls(rows, columns);
  const body = useMemo(() => controls.rows.map(children), [controls.rows, children]);
  return <TableTools {...{ controls, title, searchLabel }}>
    <div className="table-wrap" tabIndex={0} role="region" aria-label={title}>
      <table className={`plain-grid ${className}`} data-testid={testId} aria-label={title}>
        <thead><tr>
          {controls.columns.map(column => <SortableTh key={column.key} column={column} controls={controls} />)}
          {actions && <th scope="col"><span className="sr-only">{actions}</span></th>}
        </tr></thead>
        <tbody>{body}</tbody>
        {footer?.(controls.rows)}
      </table>
    </div>
  </TableTools>;
}
