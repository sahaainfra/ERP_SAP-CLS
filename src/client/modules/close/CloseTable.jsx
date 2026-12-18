import { useMemo } from 'react';
import Truncate from '../../platform/design/Truncate.jsx';
import { SortableTh, TableTools } from '../../platform/list/TableTools.jsx';
import { useTableControls } from '../../platform/list/useTableControls.js';
import './close.css';

// Only detail responses carry all the rows. The corresponding registers have
// server caps or a pager and must never offer a sort of just the visible page.
function CompleteTable({ title, rows, columns, render }) {
  const controls = useTableControls(rows, columns);
  return <TableTools title={title} controls={controls}>
    {render(controls.rows, controls.columns.map(column =>
      <SortableTh key={column.key} column={column} controls={controls} />))}
  </TableTools>;
}

export function CloseTable({ title, testid, rows, columns, actions, complete, children }) {
  const render = (visible, headers) => (
    <div className="table-scroll" role="region" aria-label={title} tabIndex={0}>
      <table className="data-table plain-grid" data-testid={testid}>
        <caption className="sr-only">{title}</caption>
        <thead><tr>{headers}{actions && <th scope="col">{actions}</th>}</tr></thead>
        <tbody>{visible.map(children)}</tbody>
      </table>
    </div>
  );
  return complete ? <CompleteTable {...{ title, rows, columns, render }} />
    : render(rows, columns.map(column => <th key={column.key} scope="col">{column.label}</th>));
}

export function Progress({ label, done, total }) {
  return total > 0 ? <progress className="close-progress" aria-label={label} value={done} max={total} /> : null;
}

// The checklist identifies who recorded the result, not an assigned user.
export const recordedBy = (t, item) => item.kind === 'AUTO' ? t('cl.auto')
  : item.doneBy ? t('step.recordedBy', { name: item.doneBy }) : t('step.noOwner');

export function statusColumn(t, prefix, order) {
  return { key: 'status', label: t('f.status'), type: 'status', order,
    labels: Object.fromEntries(order.map(status => [status, t(prefix + status)])) };
}

export function ChecklistTable({ t, rows, handover = false, editable, Badge, children }) {
  const title = t(handover ? 'ho.checklist' : 'cl.checklist');
  const prefix = handover ? 'ho.st.' : 'cl.st.';
  const columns = useMemo(() => {
    const item = { key: 'title', label: t('ho.f.item') };
    const section = { key: 'category', label: t('ho.f.section'), value: i => t(`ho.cat.${i.category}`) };
    const kind = { key: 'kind', label: t('cl.f.kind'), value: i => t(`cl.kind.${i.kind}`) };
    return [
      ...(handover ? [section, item] : [item, kind]),
      statusColumn(t, prefix, ['OPEN', 'DONE', 'NOT_APPLICABLE']),
      { key: 'owner', label: t('step.owner'), value: i => recordedBy(t, i) },
      { key: 'note', label: t(handover ? 'ho.f.evidence' : 'f.note'), value: i => i.evidence?.ref ?? i.note },
    ];
  }, [handover, prefix, t]);
  return <CloseTable complete title={title} rows={rows} columns={columns}
    testid={handover ? 'hd-items' : 'cs-items'} actions={editable && t('f.actions')}>
    {i => <tr key={handover ? i.id : i.code} data-testid={handover ? 'hd-item' : 'cs-item'}
      data-code={handover ? undefined : i.code} data-category={handover ? i.category : undefined} data-status={i.status}>
      {handover && <td data-label={t('ho.f.section')}>{t(`ho.cat.${i.category}`)}</td>}
      <td data-label={t('ho.f.item')}><span className="close-step-title"><Truncate text={i.title} lines={2} />
        {i.mandatory && <span title={t('ho.mandatory')}> *<span className="sr-only">{t('ho.mandatory')}</span></span>}</span></td>
      {!handover && <td data-label={t('cl.f.kind')}>{t(`cl.kind.${i.kind}`)}</td>}
      <td className="close-step-status" data-label={t('f.status')}><Badge t={t} status={i.status} /></td>
      <td data-label={t('step.owner')}><Truncate text={recordedBy(t, i)} lines={2} /></td>
      <td data-label={t(handover ? 'ho.f.evidence' : 'f.note')} className="small">{i.evidence?.ref ?? <Truncate text={i.note ?? ''} lines={2} />}</td>
      {editable && <td data-label={t('f.actions')}>{children(i)}</td>}
    </tr>}
  </CloseTable>;
}
