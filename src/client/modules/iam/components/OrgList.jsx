import QueryState from './QueryState.jsx';
import Truncate from '../../../platform/design/Truncate.jsx';
import { iamLabel } from '../labels.js';
import { EmptyState } from '../../../platform/feedback/states.jsx';
import { SortArrow } from '../../../platform/list/SortMenu.jsx';
import { useEffect, useRef, useState } from 'react';
import { api } from '../../../platform/api/index.js';
import { formatDateTime, toCsv } from '../../../platform/format.js';
import { Field, FormDialog, Pager, downloadCsv, errorInfo } from '../../core/pages/ui.jsx';
import { useOrgActivate, useOrgCreate, useOrgDeactivate, useOrgList, useOrgUpdate, useOrgUsers } from '../api/org.js';
import { useT } from '../../../platform/i18n/index.js';

export const STATUS_LABEL = { ACTIVE: 'Active', INACTIVE: 'Inactive', DRAFT: 'Draft', ON_HOLD: 'On hold', COMPLETED: 'Completed', CLOSED: 'Closed' };
const STATUS_CHIP = { ACTIVE: 'chip-pass', INACTIVE: 'chip-never', DRAFT: 'chip-not_applicable', ON_HOLD: 'chip-fail', COMPLETED: 'chip-never', CLOSED: 'chip-never' };
export function StatusChip({ status }) {
  const t = useT('iam');
  return <span className={`chip ${STATUS_CHIP[status] ?? 'chip-not_applicable'}`}>{iamLabel(t, STATUS_LABEL[status]) ?? status}</span>;
}

const pretty = (v) => String(v ?? '').toLowerCase().replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
export const labelOf = (options, v) => options.find(([value]) => value === v)?.[1] ?? pretty(v);

function RefSelect({ entity, name, defaultValue, required }) {
  const t = useT('iam');
  const list = useOrgList(entity, { pageSize: 200, filters: { status: 'ACTIVE' } });
  return (
    <select name={name} defaultValue={defaultValue ?? ''} required={required}>
      <option value="">{required ? t('orgList.choose') : t('orgList.none')}</option>
      {(list.data?.data ?? []).map((r) => <option key={r.id} value={r.id}>{r.code} - {r.name ?? r.legalName}</option>)}
    </select>
  );
}

function UserSelect({ name, defaultValue }) {
  const t = useT('iam');
  const users = useOrgUsers('');
  return (
    <select name={name} defaultValue={defaultValue ?? ''}>
      <option value="">{t('orgList.nobodyYet')}</option>
      {(users.data ?? []).map((u) => <option key={u.id} value={u.id}>{u.displayName} ({u.username})</option>)}
    </select>
  );
}

const LINK_TYPES = [['DEPARTMENT', 'Department', 'departments'], ['PROJECT', 'Project', 'projects'], ['SITE', 'Site', 'sites']];

/** Two linked controls: what a cost centre is mapped to (department, project or site) and which one. */
function LinkedPicker({ row, error }) {
  const t = useT('iam');
  const [type, setType] = useState(row?.linkedType ?? '');
  const entity = LINK_TYPES.find(([v]) => v === type)?.[2];
  const list = useOrgList(entity ?? 'projects', { pageSize: 200, enabled: Boolean(entity) });
  return (
    <>
      <Field label={t('orgList.mappedTo')} name="linkedType" error={error}>
        <select name="linkedType" value={type} onChange={(e) => setType(e.target.value)}>
          <option value="">{t('orgList.nothingAGeneralCost')}</option>
          {LINK_TYPES.map(([v, l]) => <option key={v} value={v}>{iamLabel(t, l)}</option>)}
        </select>
      </Field>
      {entity && (
        <Field label={LINK_TYPES.find(([v]) => v === type)[1]} name="linkedId" error={error}>
          <select name="linkedId" key={type} defaultValue={row?.linkedType === type ? row.linkedId : ''} required>
            <option value="">{t('orgList.choose')}</option>
            {(list.data?.data ?? []).map((r) => <option key={r.id} value={r.id}>{r.code} - {r.name}</option>)}
          </select>
        </Field>
      )}
    </>
  );
}

/** One input of a form, from its description: text, textarea, number, date, time, select, ref (another list) or user. */
export function FieldInput({ spec, row, error }) {
  const t = useT('iam');
  if (spec.type === 'link') return <LinkedPicker row={row} error={error} />;
  const value = row?.[spec.name];
  const common = { name: spec.name, required: spec.required, 'aria-invalid': Boolean(error?.fields?.[spec.name]) };
  let input;
  if (spec.type === 'select') {
    input = (
      <select {...common} defaultValue={value ?? spec.default ?? ''}>
        {!spec.required && <option value="">{t('orgList.none')}</option>}
        {spec.options.map(([v, l]) => <option key={v} value={v}>{iamLabel(t, l)}</option>)}
      </select>
    );
  } else if (spec.type === 'ref') input = <RefSelect entity={spec.ref} name={spec.name} defaultValue={value} required={spec.required} />;
  else if (spec.type === 'user') input = <UserSelect name={spec.name} defaultValue={value} />;
  else if (spec.type === 'textarea') input = <textarea {...common} rows="2" defaultValue={value ?? ''} maxLength={spec.max ?? 400} />;
  else if (spec.type === 'number') input = <input {...common} type="number" step={spec.step ?? 1} min={spec.min} max={spec.max} defaultValue={value ?? spec.default ?? ''} />;
  else input = <input {...common} type={spec.type === 'date' ? 'date' : spec.type === 'time' ? 'time' : 'text'} defaultValue={value ?? ''} maxLength={spec.max ?? 200} />;
  return <Field label={`${iamLabel(t, spec.label)}${spec.required ? ' *' : ''}`} name={spec.name} error={error} hint={iamLabel(t, spec.hint)}>{input}</Field>;
}

/** Turn the submitted form into the body the API expects. */
export function readForm(f, fields, { creating }) {
  const body = {};
  for (const spec of fields) {
    if (spec.type === 'link') {
      const type = String(f.get('linkedType') ?? '');
      if (type) { body.linkedType = type; body.linkedId = Number(f.get('linkedId')); } else if (!creating) { body.linkedType = null; body.linkedId = null; }
      continue;
    }
    if (!f.has(spec.name)) continue;
    if (spec.createOnly && !creating) continue;
    const raw = String(f.get(spec.name)).trim();
    if (raw === '') {
      if (!creating && !spec.required) body[spec.name] = null;
      continue;
    }
    body[spec.name] = ['number', 'ref', 'user'].includes(spec.type) ? Number(raw) : raw;
  }
  return body;
}

const COL_KEY = (entity) => `erp.cols.${entity}`;
const loadCols = (entity, columns) => {
  try {
    const saved = JSON.parse(localStorage.getItem(COL_KEY(entity)) ?? 'null');
    if (Array.isArray(saved)) return saved.filter((k) => columns.some((c) => c.key === k));
  } catch {
    /* defaults */
  }
  return columns.map((c) => c.key);
};

/**
 * A list report of one organisation entity: search, filters, sortable columns, column chooser, paging, CSV export, and the
 * create, edit, deactivate and activate dialogs. `fields` describes the form; `onOpen` makes the code a link to an object page.
 */
export default function OrgList({ entity, title, noun, columns, fields, filters = [], fixedFilters = {}, defaults = {}, canManage, controlled = false, onOpen, hint, newLabel, reportScope }) {
  const t = useT('iam');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [q, setQ] = useState('');
  const [sort, setSort] = useState('code');
  const [filter, setFilter] = useState({});
  const [visible, setVisible] = useState(() => loadCols(entity, columns));
  const list = useOrgList(entity, { page, pageSize, q, sort, filters: { ...Object.fromEntries(Object.entries(filter).filter(([, v]) => v)), ...fixedFilters } });
  const create = useOrgCreate(entity);
  const update = useOrgUpdate(entity);
  const deactivate = useOrgDeactivate(entity);
  const activate = useOrgActivate(entity);
  const formDialog = useRef(null);
  const stateDialog = useRef(null);
  const [target, setTarget] = useState(null);
  const [state, setState] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');
  const confirmed = !list.isError && !list.isPlaceholderData;
  const result = reportScope && !confirmed ? undefined : list.data;
  const rows = result?.data ?? [];
  const exportRequest = useRef(null);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');
  useEffect(() => () => exportRequest.current?.abort(), []);
  const selectedFilters = [q, STATUS_LABEL[filter.status], ...filters.map(fl => fl.options.find(([v]) => v === filter[fl.name])?.[1])].filter(Boolean);
  const showActions = !reportScope || (canManage && (!onOpen || !controlled));
  const shown = columns.filter((c) => visible.includes(c.key));

  const toggleSort = (key) => setSort((s) => (s === key ? `-${key}` : key));
  const setCols = (next) => {
    setVisible(next);
    try { localStorage.setItem(COL_KEY(entity), JSON.stringify(next)); } catch { /* the choice lasts for this page view */ }
  };

  const exportCsv = async () => {
    if (exportRequest.current) return;
    const controller = new AbortController();
    exportRequest.current = controller;
    setExporting(true);
    setExportError('');
    try {
      const all = [];
      const params = new URLSearchParams({ pageSize: '200', q, sort });
      for (const [k, v] of Object.entries({ ...filter, ...fixedFilters })) if (v) params.set(`filter[${k}]`, v);
      for (let p = 1; ; p += 1) {
        params.set('page', String(p));
        const res = await api.get(`/iam/org/${entity}?${params}`, { signal: controller.signal });
        all.push(...res.data);
        if (p >= res.meta.totalPages) break;
      }
      if (controller.signal.aborted) return;
      const csv = toCsv(shown.map(c => c.label), all.map(r => shown.map(c => c.text ? c.text(r) : r[c.key] ?? '')));
      params.delete('page');
      params.delete('pageSize');
      downloadCsv(`${entity}.csv`, csv, undefined, all.length, reportScope ? Object.fromEntries(params) : undefined);
    } catch (err) {
      if (!controller.signal.aborted) setExportError(errorInfo(err).form);
    } finally {
      exportRequest.current = null;
      if (!controller.signal.aborted) setExporting(false);
    }
  };

  const openForm = (row) => { setTarget(row ?? null); setError(null); formDialog.current?.showModal(); };
  const openState = (row, kind) => { setState({ row, kind }); setError(null); stateDialog.current?.showModal(); };
  const blockers = (error?.raw ?? []).filter((d) => d.field === 'blockers');

  return (
    <>
      {hint && <p className="muted">{iamLabel(t, hint)}</p>}
      <p role="status" className="notice" data-testid={`${entity}-notice`}>{notice}</p>
      <div className="toolbar">
        <label className="field field-inline"><span className="sr-only">{t('orgList.search')}{' '}{title}</span><input type="search" placeholder={t('orgList.searchTitle', { title: title.toLowerCase() })} value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} /></label>
        <label className="field field-inline"><span className="sr-only">{t('orgList.status')}</span>
          <select value={filter.status ?? ''} onChange={(e) => { setFilter((f) => ({ ...f, status: e.target.value })); setPage(1); }} aria-label={t('orgList.status')}>
            <option value="">{t('orgList.anyStatus')}</option>
            {Object.entries(STATUS_LABEL).filter(([k]) => !(entity !== 'projects' && ['ON_HOLD', 'COMPLETED', 'CLOSED'].includes(k)) && !(!['projects', 'sites'].includes(entity) && k === 'DRAFT')).map(([k, v]) => <option key={k} value={k}>{iamLabel(t, v)}</option>)}
          </select>
        </label>
        {filters.map((fl) => (
          <label key={fl.name} className="field field-inline"><span className="sr-only">{iamLabel(t, fl.label)}</span>
            <select aria-label={fl.label} value={filter[fl.name] ?? ''} onChange={(e) => { setFilter((f) => ({ ...f, [fl.name]: e.target.value })); setPage(1); }}>
              <option value="">{iamLabel(t, fl.label)}{t('orgList.any')}</option>
              {fl.options.map(([v, l]) => <option key={v} value={v}>{iamLabel(t, l)}</option>)}
            </select>
          </label>
        ))}
        <label className="field field-inline"><span className="sr-only">{t('orgList.rowsPerPage')}</span>
          <select aria-label={t('orgList.rowsPerPage')} value={pageSize} onChange={(e) => { setPageSize(Number(e.target.value)); setPage(1); }}>{[25, 50, 100].map((n) => <option key={n} value={n}>{t('orgList.perPage', { n: n ?? '' })}</option>)}</select>
        </label>
        <details className="col-chooser">
          <summary className="btn"><Truncate text={t('orgList.columns')} /></summary>
          <div className="col-chooser-list" role="group" aria-label={t('orgList.chooseColumns')}>
            {columns.map((c) => (
              <label key={c.key}><input type="checkbox" checked={visible.includes(c.key)} disabled={visible.length === 1 && visible.includes(c.key)} onChange={(e) => setCols(e.target.checked ? [...visible, c.key] : visible.filter((k) => k !== c.key))} /> {iamLabel(t, c.label)}</label>
            ))}
          </div>
        </details>
        <button type="button" className="btn" disabled={rows.length === 0 || exporting} onClick={exportCsv}><Truncate text={t(exporting ? 'orgList.exporting' : 'orgList.exportCsv')} /></button>
        {canManage && <button type="button" className="btn btn-primary" onClick={() => openForm(null)}><Truncate text={newLabel ?? t('orgList.newRecord', { noun })} /></button>}
      </div>
      {exportError && <p role="alert">{t('orgList.exportFailed')} {exportError}</p>}
      {reportScope && <p role="status" className="organisation-summary">
        {reportScope} · {selectedFilters.join(' · ') || t('organisation.allRecords')}
        {result && <> · {t('organisation.matching', { total: result.meta.total })} · {t('organisation.updated', { time: formatDateTime(new Date(list.dataUpdatedAt).toISOString()) })}</>}
      </p>}
      {reportScope && list.isPlaceholderData && <p role="status">{t('organisation.loading')}</p>}
      <QueryState query={list} what={title.toLowerCase()} permission="org.view" />
      {result && rows.length === 0 && (
        <EmptyState title={t('orgList.no') + ' ' + title.toLowerCase()} message={q || Object.values(filter).some(Boolean) ? t('orgList.nothingMatchesThoseFilters') : canManage ? t('orgList.firstRecord', { noun }) : t('orgList.noRecords', { title: title.toLowerCase() })} action={canManage && !q && <button type="button" className="btn" onClick={() => openForm(null)}><Truncate text={newLabel ?? t('orgList.newRecord', { noun })} /></button>} />
      )}
      {rows.length > 0 && (
        <>
          <div className="table-wrap" role={reportScope ? "region" : undefined} aria-label={reportScope ? title : undefined} tabIndex={reportScope ? 0 : undefined}>
            <table>
              <caption className="sr-only">{title}</caption>
              <thead>
                <tr>
                  {shown.map((c) => (
                    <th key={c.key} aria-sort={sort === c.sort ? 'ascending' : sort === `-${c.sort}` ? 'descending' : undefined}>
                      {c.sort ? <button type="button" className="th-sort" onClick={() => toggleSort(c.sort)}>{iamLabel(t, c.label)}<SortArrow direction={sort === c.sort ? 'ascending' : sort === `-${c.sort}` ? 'descending' : 'none'} /></button> : iamLabel(t, c.label)}
                    </th>
                  ))}
                  {showActions && <th><span className="sr-only">{t('orgList.actions')}</span></th>}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} data-testid={`${entity}-row-${r.code}`}>
                    {shown.map((c, i) => (
                      <td key={c.key} data-label={iamLabel(t, c.label)}>
                        {i === 0 && onOpen ? <a href="#open" onClick={(e) => { e.preventDefault(); onOpen(r); }}><Truncate text={c.render ? c.render(r) : r[c.key]} /></a> : c.key === 'status' ? <StatusChip status={r.status} /> : <Truncate text={c.render ? c.render(r) : (r[c.key] ?? '')} />}
                      </td>
                    ))}
                    {showActions && <td data-label={t('elevation.actions')}>
                      {canManage && (
                        <div className="actions">
                          {!onOpen && <button type="button" className="btn btn-small" onClick={() => openForm(r)} aria-label={t('orgList.editByCode', { code: r.code })}><Truncate text={t('orgList.edit')} /></button>}
                          {r.status === 'INACTIVE' && !controlled && <button type="button" className="btn btn-small" onClick={() => openState(r, 'activate')} aria-label={t('orgList.activateCode', { code: r.code })}><Truncate text={t('orgList.activate')} /></button>}
                          {r.status !== 'INACTIVE' && !controlled && <button type="button" className="btn btn-small" onClick={() => openState(r, 'deactivate')} aria-label={t('orgList.deactivateCode', { code: r.code })}><Truncate text={t('orgList.deactivate')} /></button>}
                        </div>
                      )}
                    </td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager meta={list.data.meta} page={page} setPage={setPage} noun={title.toLowerCase()} />
        </>
      )}

      <FormDialog
        dialogRef={formDialog}
        title={target ? t('orgList.editCode', { noun, code: target.code }) : t('orgList.newRecord', { noun })}
        reason={Boolean(target)}
        error={error}
        busy={create.isPending || update.isPending}
        onSubmit={async (f) => {
          setError(null);
          try {
            const body = readForm(f, fields, { creating: !target });
            if (target) await update.mutateAsync({ id: target.id, version: target.version, ...body, reason: String(f.get('reason')) });
            else await create.mutateAsync({ ...defaults, ...body });
            formDialog.current?.close();
            setNotice(target ? t('feedback.saved', { value: noun, code: target.code }) : t('feedback.created', { value: noun }));
          } catch (err) {
            setError(errorInfo(err));
          }
        }}
      >
        <div key={target?.id ?? 'new'} className="form-grid">
          {fields.filter((s) => !(target && s.createOnly)).map((s) => <FieldInput key={s.name} spec={s} row={target} error={error} />)}
        </div>
      </FormDialog>

      <FormDialog
        dialogRef={stateDialog}
        title={t(state?.kind === 'activate' ? 'orgList.activateRecord' : 'orgList.deactivateRecord', { noun, code: state?.row.code ?? '' })}
        submitLabel={t(state?.kind === 'activate' ? 'orgList.activate' : 'orgList.deactivate')}
        error={error?.raw?.some?.((d) => d.field === 'blockers') ? { ...error, form: error.form } : error}
        busy={deactivate.isPending || activate.isPending}
        onSubmit={async (f) => {
          setError(null);
          try {
            const body = { id: state.row.id, version: state.row.version, reason: String(f.get('reason')) };
            if (state.kind === 'activate') await activate.mutateAsync(body);
            else await deactivate.mutateAsync(body);
            stateDialog.current?.close();
            setNotice(t('feedback.status', { value: noun, code: state.row.code, extra: t(state.kind === 'activate' ? 'user.active' : 'labels.inactive').toLowerCase() }));
          } catch (err) {
            setError({ ...errorInfo(err), raw: err.details ?? [] });
          }
        }}
      >
        <p className="muted">{t('orgList.recordedInTheAudit')}</p>
        {blockers.length > 0 && (
          <div className="state state-error" role="alert" data-testid="blockers">
            <h3><Truncate lines={2} text={t('orgList.blockedByOpenRecords')} /></h3>
            <ul>{blockers.map((b, i) => <li key={i}>{b.message}</li>)}</ul>
          </div>
        )}
      </FormDialog>
    </>
  );
}
