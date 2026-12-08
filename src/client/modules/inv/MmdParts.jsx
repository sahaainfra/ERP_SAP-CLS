import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import { Field, Link } from '../core/pages/ui.jsx';
import { Region } from '../site/records-parts.jsx';
import { Act } from './inv-cls.jsx';
import { fmtDate, fmtQty, fmtRs, mm } from './api.js';

// Pieces the materials dashboard and the lifecycle funnel share (part 16.11): the filter panel, a record table and an export.
// P484-P485: the filters are labelled fields (stacked on a phone, 44 px) whose problems are said against them; the records name their row by the document and close with the total; the export works
// one at a time, says when the file is ready and says why it failed on the page (never a browser alert).
export const rs = (paise) => fmtRs(paise);

/** Project, store and period. Choosing a project narrows the stores; choosing neither is the company view. `error` is the period check (from / to). */
export function FilterPanel({ value, onChange, children, error = null, testId = 'md-filters' }) {
  const t = useT('inv'); const pq = useQuery({ queryKey: ['inv', 'mm-projects'], queryFn: mm.projects, retry: false }); const sq = useQuery({ queryKey: ['inv', 'mm-stores', value.projectId ?? ''], queryFn: () => mm.stores(value.projectId), retry: false });
  const set = (k, v) => onChange({ ...value, [k]: v, ...(k === 'projectId' && value.storeId !== undefined ? { storeId: '' } : {}) });
  const any = ['projectId', 'storeId', 'from', 'to'].some((k) => value[k]);
  return (
    <form className="mdm-panel no-print pr-form" onSubmit={(e) => e.preventDefault()} aria-label={t('md.filters')} data-testid={testId}><div className="form-grid">
      <Field label={t('md.project')} name="projectId" error={null}><select id={`${testId}-project-i`} value={value.projectId ?? ''} onChange={(ev) => set('projectId', ev.target.value)} data-testid="md-project"><option value="">{t('md.allProjects')}</option>{(pq.data ?? []).map((p) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}</select></Field>
      {value.storeId !== undefined && <Field label={t('md.store')} name="storeId" error={null}><select id={`${testId}-store-i`} value={value.storeId ?? ''} onChange={(ev) => set('storeId', ev.target.value)} data-testid="md-store"><option value="">{t('md.allStores')}</option>{(sq.data ?? []).map((s) => <option key={s.id} value={s.id}>{s.code} · {s.name}</option>)}</select></Field>}
      <Field label={t('md.from')} name="from" error={error}><input id={`${testId}-from-i`} type="date" value={value.from ?? ''} onChange={(ev) => set('from', ev.target.value)} data-testid="md-from" /></Field>
      <Field label={t('md.to')} name="to" error={error}><input id={`${testId}-to-i`} type="date" value={value.to ?? ''} onChange={(ev) => set('to', ev.target.value)} data-testid="md-to" /></Field>{children}</div>
      {any && <div className="pr-actions pr-big"><button type="button" className="btn" onClick={() => onChange(Object.fromEntries(Object.keys(value).map((k) => [k, ''])))} data-testid={`${testId}-clear`}>{t('md.clearFilters')}</button></div>}</form>
  );
}

/** The records behind a figure: one table for every kind, the document as the row header, the quantity and value totals when they add up (one unit). */
export function RecordTable({ rows, testId = 'md-drill-table', empty, caption }) {
  const t = useT('inv');
  if (!rows?.length) return <p className="muted" data-testid={`${testId}-empty`}>{empty ?? t('md.noRecords')}</p>;
  const units = new Set(rows.filter((r) => r.qty != null).map((r) => r.uom ?? '')); const valued = rows.some((r) => r.value != null);
  const qty = rows.reduce((s, r) => s + Number(r.qty || 0), 0); const value = rows.reduce((s, r) => s + Number(r.value || 0), 0);
  return (
    <Region label={caption ?? t('md.records')} testid={`${testId}-region`}><table className="data-table" data-testid={testId}>{caption && <caption>{caption}</caption>}<thead><tr><th scope="col">{t('md.record')}</th><th scope="col">{t('md.detail')}</th><th scope="col">{t('md.project')}</th><th scope="col">{t('md.store')}</th><th scope="col">{t('md.date')}</th><th scope="col" className="num">{t('md.age')}</th><th scope="col" className="num">{t('md.qty')}</th><th scope="col" className="num">{t('md.valueRs')}</th></tr></thead>
      <tbody>{rows.map((r) => <tr key={r.id} data-testid={`${testId}-row`}><th scope="row" data-label={t('md.record')}>{r.link ? <Link to={r.link}>{r.docNo}</Link> : r.docNo}</th><td data-label={t('md.detail')}>{r.label}{r.note ? <span className="muted small"> · {r.note}</span> : null}</td><td data-label={t('md.project')}>{r.project ?? ''}</td><td data-label={t('md.store')}>{r.store ?? ''}</td><td data-label={t('md.date')}>{r.date ? fmtDate(r.date.length === 10 ? r.date : r.date.slice(0, 10)) : ''}</td>
        <td className="num" data-label={t('md.age')}>{r.ageDays ?? ''}</td><td className="num" data-label={t('md.qty')}>{r.qty == null ? '' : `${fmtQty(r.qty)}${r.uom ? ` ${r.uom}` : ''}`}</td><td className="num" data-label={t('md.valueRs')}>{r.value == null ? '' : rs(r.value)}</td></tr>)}</tbody>
      {rows.length > 1 && (units.size === 1 || valued) && <tfoot><tr data-testid={`${testId}-total`}><th scope="row" colSpan={6}>{t('total')}</th><td className="num">{units.size === 1 ? `${fmtQty(qty)}${[...units][0] ? ` ${[...units][0]}` : ''}` : ''}</td><td className="num">{valued ? rs(value) : ''}</td></tr></tfoot>}</table></Region>
  );
}

/** CSV download of what is on screen: the server applies the same filters, scope and value masks. One at a time; ready or failed is said by the page's `act`. */
export function ExportButton({ act, query, name, label, testId = 'md-export' }) {
  const t = useT('inv');
  const go = () => act.run(testId, async () => { try { await mm.exportFile(query, name); return true; } catch (e) { throw Object.assign(new Error(t('md.exportFailed')), { status: e?.status }); } }, t('cls.fileReady'));
  return <Act t={t} act={act} k={testId} label={label ?? t('md.export')} onClick={go} testid={testId} />;
}
