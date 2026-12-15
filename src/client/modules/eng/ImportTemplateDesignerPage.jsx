import { ActionBar } from '../../platform/forms/layout.jsx';
import Truncate from '../../platform/design/Truncate.jsx';
import './eng-pages.css';
import PlainTable from '../../platform/list/TableTools.jsx';
import { useMemo, useEffect, useRef, useState } from 'react';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { formatDateTime } from '../../platform/format.js';
import { useDesigner, useProposeTemplate } from '../../platform/excel/api.js';
import { ErrorSummary } from '../../platform/forms/index.js';
import { fieldId } from '../../platform/forms/useForm.js';
import { Field, Link, can, errorInfo, usePageTitle } from '../core/pages/ui.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';
import './ImportTemplateDesignerPage.css';

// Import Template Designer (part 04.13, section 7.3): the wording of each import template (labels, help, instructions), the columns that are made required, and whether a large file may be saved in chunks.
// The columns, their types and the rules belong to the module that registered the import and are shown, not edited. A change waits for a second person to approve it (maker-checker); the history lists every version.
const FORMULA = /^[=+\-@]/;

/** The values the form starts from: the template as it is in force now. */
const startOf = (t) => ({
  cols: Object.fromEntries(t.columns.map((c) => [c.key, { label: c.label, help: c.help ?? '', required: Boolean(c.required) }])),
  instr: t.instructions ?? '',
  settings: { allowChunked: Boolean(t.settings.allowChunked), chunkSize: String(t.settings.chunkSize) },
});

/** The request the form describes, in the shape the server already takes (only what differs from the module's own defaults). */
const bodyOf = (t, f, reason) => ({
  importType: t.code,
  columns: Object.fromEntries(t.columns.flatMap((c) => {
    const v = f.cols[c.key]; const o = {};
    if (v.label !== c.defaultLabel) o.label = v.label;
    if ((v.help ?? '') !== (c.defaultHelp ?? '')) o.help = v.help;
    if (v.required && !c.defaultRequired) o.required = true;
    return Object.keys(o).length ? [[c.key, o]] : [];
  })),
  instructions: f.instr,
  settings: { allowChunked: f.settings.allowChunked, chunkSize: Number(f.settings.chunkSize) },
  reason,
});

/** The checks the server makes, made first so that the person sees every problem at once. */
function check(t, f, tt) {
  const fields = {};
  for (const c of t.columns) {
    const label = f.cols[c.key].label;
    if (!label.trim()) fields[`columns.${c.key}.label`] = tt('importTemplateDesigner.labelRequired');
    else if (FORMULA.test(label)) fields[`columns.${c.key}.label`] = tt('importTemplateDesigner.labelFormula');
  }
  const labels = t.columns.map((c) => f.cols[c.key].label.trim().toLowerCase()).filter(Boolean);
  if (new Set(labels).size !== labels.length) fields.columns = tt('importTemplateDesigner.labelsDuplicate');
  const size = f.settings.chunkSize;
  if (!/^\d+$/.test(String(size).trim()) || Number(size) < 10 || Number(size) > 5000) fields['settings.chunkSize'] = tt('importTemplateDesigner.chunkSizeRange');
  return fields;
}

export default function ImportTemplateDesignerPage({ session }) {
  const tt = useT('eng');
  const historyColumns = useMemo(() => [
    { key: 'version', label: tt('importTemplateDesigner.version2'), type: 'number' },
    { key: 'status', label: tt('importTemplateDesigner.status'), type: 'status' },
    { key: 'by', label: tt('importTemplateDesigner.by') },
    { key: 'at', label: tt('importTemplateDesigner.when'), type: 'date' },
    { key: 'reason', label: tt('importTemplateDesigner.reason') },
  ], [tt]);
  usePageTitle(tt('importTemplateDesigner.importTemplateDesigner'));
  const allowed = can(session, 'xl.template.view');
  const q = useDesigner();
  const propose = useProposeTemplate();
  const [code, setCode] = useState('');
  const [form, setForm] = useState(null);
  const [loadedFor, setLoadedFor] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState(null);
  const [sent, setSent] = useState(false);
  const attempt = useRef({ body: '', key: '' });
  const types = q.data?.types ?? [];
  const t = types.find((x) => x.code === code);
  // The form is filled from the template in force when the import or its active version changes, never by a background refresh, so that what the person typed stays.
  const version = t ? `${t.code}:${t.version}` : '';
  useEffect(() => { if (!code && types.length) setCode(types[0].code); }, [types, code]);
  useEffect(() => { setSent(false); setError(null); setReason(''); }, [code]);
  useEffect(() => { if (t && loadedFor !== version) { setForm(startOf(t)); setLoadedFor(version); } }, [t, version, loadedFor]);
  if (!allowed) return <NoPermission what={tt('engWhat.theImportTemplates')} permission="xl.template.view" />;
  if (q.isPending) return <Skeleton label={tt('importTemplateDesigner.loadingTheTemplates')} rows={4} />;
  if (q.isError) return <ErrorState title={tt('importTemplateDesigner.theTemplatesCouldNot')} error={q.error} onRetry={() => q.refetch()} />;
  if (!types.length) return <section className="eng-workspace" aria-labelledby="dt-title"><PageHeader id="dt-title" title={tt('importTemplateDesigner.importTemplateDesigner')} /><EmptyState title={tt('importTemplateDesigner.noImportRegistered')} message={tt('engMessage.modulesRegisterTheirImportsNoneIs')} /></section>;
  const f = t && loadedFor === version ? form : null;
  const edit = q.data.canEdit && !t?.pending;
  const start = t ? startOf(t) : null;
  const changed = Boolean(f && start) && JSON.stringify({ ...f, settings: { ...f.settings, chunkSize: String(f.settings.chunkSize).trim() } }) !== JSON.stringify(start);
  const touch = () => { setSent(false); };
  const set = (key, patch) => { touch(); setForm((cur) => ({ ...cur, cols: { ...cur.cols, [key]: { ...cur.cols[key], ...patch } } })); };
  const setSettings = (patch) => { touch(); setForm((cur) => ({ ...cur, settings: { ...cur.settings, ...patch } })); };
  const labelOf = (path) => {
    const m = /^columns\.([^.]+)\.(label|help|required)$/.exec(path);
    if (m) return `${tt('importTemplateDesigner.column')} ${m[1]}: ${tt(`importTemplateDesigner.${m[2] === 'label' ? 'labelInTheTemplate' : m[2]}`)}`;
    return {
      columns: tt('importTemplateDesigner.columns'), instructions: tt('importTemplateDesigner.instructions'), reason: tt('importTemplateDesigner.reason'),
      'settings.chunkSize': tt('importTemplateDesigner.chunkSize'), 'settings.allowChunked': tt('importTemplateDesigner.allowSavingInChunks'), importType: tt('importTemplateDesigner.import'),
    }[path] ?? path;
  };
  const send = (e) => {
    e.preventDefault();
    const problems = check(t, f, tt);
    if (Object.keys(problems).length) { setError({ form: tt('importTemplateDesigner.correctTheFields'), fields: problems }); return; }
    setError(null);
    const body = bodyOf(t, f, reason);
    const json = JSON.stringify(body);
    if (attempt.current.body !== json) attempt.current = { body: json, key: globalThis.crypto.randomUUID() };
    propose.mutate({ ...body, key: attempt.current.key }, {
      onSuccess: () => { attempt.current = { body: '', key: '' }; setSent(true); setReason(''); setForm(startOf(t)); },
      onError: (er) => {
        const info = errorInfo(er);
        // a change that arrived without its answer, or another person's change that is now waiting: show the template as it is now and keep what was typed
        if (er?.status === 409 || !er?.status) q.refetch();
        setError(er?.status === 409 ? { ...info, form: `${info.form} ${tt('importTemplateDesigner.yourValuesAreKept')}` } : info);
      },
    });
  };
  const cellError = (key, part) => error?.fields?.[`columns.${key}.${part}`];
  return (
    <section aria-labelledby="dt-title" className="import-template-designer eng-workspace" data-testid="template-designer">
      <PageHeader id="dt-title" title={tt('importTemplateDesigner.importTemplateDesigner')} subtitle={tt('importTemplateDesigner.changeTheWordingAnd')} />
      <label className="field"><span>{tt('importTemplateDesigner.import')}</span><select value={code} onChange={(e) => setCode(e.target.value)} data-testid="designer-type">{types.map((x) => <option key={x.code} value={x.code}>{x.label}{' '}{tt('importTemplateDesigner.version', { version: x.version ?? '' })})</option>)}</select></label>
      {t && <p className="muted small" data-testid="designer-scope">{tt('importTemplateDesigner.scope', { module: t.module ?? '', version: t.version ?? 0, maxRows: t.maxRows ?? '' })}</p>}
      {t?.pending && <p role="status" className="notice" data-testid="designer-pending">{tt('importTemplateDesigner.aChangeIsWaiting', { by: t.pending.by ?? '' })}: {t.pending.reason}).{t.pending.instanceId ? <> <Link to={`/workflow/instance?id=${t.pending.instanceId}`}><Truncate text={tt('importTemplateDesigner.openTheApproval')} /></Link></> : ''}</p>}
      {!q.data.canEdit && <p className="muted" data-testid="designer-readonly">{tt('importTemplateDesigner.readOnly')}</p>}
      {sent && <p role="status" className="notice" data-testid="designer-sent">{tt('importTemplateDesigner.sentForApprovalThe')}</p>}
      {t && f && (
        <form className="form-grid" onSubmit={send} noValidate aria-label={tt('importTemplateDesigner.changeTheTemplate')}>
          <ErrorSummary formError={error} errors={error?.fields} labelOf={labelOf} />
          <fieldset disabled={!edit} className="form-section">
            <legend>{tt('importTemplateDesigner.columns')}</legend>
            {error?.fields?.columns && <p className="field-error" id="dt-columns-error">{error.fields.columns}</p>}
            <div className="table-wrap" tabIndex={0} role="region" id={fieldId('columns')} aria-label={tt('importTemplateDesigner.columns')} aria-describedby={error?.fields?.columns ? 'dt-columns-error' : undefined}><table className="grid" data-testid="designer-columns"><thead><tr><th>{tt('importTemplateDesigner.column')}</th><th>{tt('importTemplateDesigner.kind')}</th><th>{tt('importTemplateDesigner.labelInTheTemplate')}</th><th>{tt('importTemplateDesigner.help')}</th><th>{tt('importTemplateDesigner.required')}</th></tr></thead>
              <tbody>{t.columns.map((c) => (
                <tr key={c.key}><th scope="row" data-label={tt('importTemplateDesigner.column')}>{c.key}</th><td data-label={tt('importTemplateDesigner.kind')}>{c.type}</td>
                  <td data-label={tt('engTable.label')}>
                    <input id={fieldId(`columns.${c.key}.label`)} aria-label={tt('engDetail.label', { a: c.key })} value={f.cols[c.key]?.label ?? ''} maxLength={60} onChange={(e) => set(c.key, { label: e.target.value })} aria-invalid={cellError(c.key, 'label') ? true : undefined} aria-describedby={cellError(c.key, 'label') ? `dt-err-${c.key}-label` : undefined} />
                    {cellError(c.key, 'label') && <span className="field-error" id={`dt-err-${c.key}-label`}>{cellError(c.key, 'label')}</span>}
                  </td>
                  <td data-label={tt('importTemplateDesigner.help')}>
                    <input id={fieldId(`columns.${c.key}.help`)} aria-label={tt('engDetail.help', { a: c.key })} value={f.cols[c.key]?.help ?? ''} maxLength={300} onChange={(e) => set(c.key, { help: e.target.value })} aria-invalid={cellError(c.key, 'help') ? true : undefined} aria-describedby={cellError(c.key, 'help') ? `dt-err-${c.key}-help` : undefined} />
                    {cellError(c.key, 'help') && <span className="field-error" id={`dt-err-${c.key}-help`}>{cellError(c.key, 'help')}</span>}
                  </td>
                  <td data-label={tt('importTemplateDesigner.required')}><label className="dt-check"><input type="checkbox" id={fieldId(`columns.${c.key}.required`)} aria-label={tt('engDetail.required', { a: c.key })} checked={Boolean(f.cols[c.key]?.required)} disabled={c.defaultRequired} onChange={(e) => set(c.key, { required: e.target.checked })} /><span className="muted small">{c.defaultRequired ? tt('importTemplateDesigner.alwaysRequired') : ''}</span></label></td></tr>))}</tbody></table></div>
          </fieldset>
          <Field label={tt('importTemplateDesigner.instructionsOneLineEach')} name="instructions" error={error}><textarea id={fieldId('instructions')} rows="4" value={f.instr} maxLength={2000} disabled={!edit} onChange={(e) => { touch(); setForm((cur) => ({ ...cur, instr: e.target.value })); }} /></Field>
          <fieldset disabled={!edit || !t.chunkedPossible} className="form-section">
            <legend>{tt('importTemplateDesigner.largeFiles')}</legend>
            <label className="field dt-check"><span><input type="checkbox" id={fieldId('settings.allowChunked')} checked={f.settings.allowChunked} onChange={(e) => setSettings({ allowChunked: e.target.checked })} />{' '}{tt('importTemplateDesigner.allowSavingInChunks')}{t.chunkedPossible ? '' : ' ' + tt('importTemplateDesigner.thisImportIsAlways')}</span></label>
            <Field label={tt('importTemplateDesigner.rowsInAChunk')} name="settings.chunkSize" error={error}><input id={fieldId('settings.chunkSize')} type="number" inputMode="numeric" min="10" max="5000" step="1" value={f.settings.chunkSize} onChange={(e) => setSettings({ chunkSize: e.target.value })} data-testid="designer-chunk-size" /></Field>
          </fieldset>
          {edit && <>
            <Field label={tt('importTemplateDesigner.reasonForTheChange')} name="reason" error={error}><input id={fieldId('reason')} value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} data-testid="designer-reason" /></Field>
            {!changed && <p className="muted small" id="dt-unchanged" data-testid="designer-unchanged">{tt('importTemplateDesigner.nothingChanged')}</p>}
            <ActionBar>
              <button type="submit" className="btn btn-primary" disabled={propose.isPending || !changed || reason.trim().length < 5} aria-describedby={!changed ? 'dt-unchanged' : undefined} data-testid="designer-send"><Truncate text={propose.isPending ? tt('importTemplateDesigner.sending') : tt('importTemplateDesigner.sendForApproval')} /></button>
              {changed && <button type="button" className="btn" disabled={propose.isPending} onClick={() => { setForm(startOf(t)); setError(null); }} data-testid="designer-reset"><Truncate text={tt('importTemplateDesigner.undoChanges')} /></button>}
            </ActionBar>
          </>}
        </form>)}
      {t && t.history.length > 0 && (
        <section className="card" aria-labelledby="dt-history"><h2 id="dt-history"><Truncate text={tt('importTemplateDesigner.history')} lines={2} /></h2>
          <PlainTable title={tt('importTemplateDesigner.versions')} rows={t.history} columns={historyColumns} testId="designer-history">
            {(h) => <tr key={h.version}><th scope="row" data-label={tt('importTemplateDesigner.version2')}>{h.version}</th><td data-label={tt('importTemplateDesigner.status')}><StatusBadge status={h.status === 'ACTIVE' ? 'approved' : h.status === 'PENDING' ? 'submitted' : h.status === 'REJECTED' ? 'rejected' : 'cancelled'} label={h.status.charAt(0) + h.status.slice(1).toLowerCase()} /></td><td data-label={tt('importTemplateDesigner.by')}>{h.by}</td><td data-label={tt('importTemplateDesigner.when')}>{formatDateTime(h.at)}</td><td data-label={tt('importTemplateDesigner.reason')}>{h.reason}</td></tr>}
          </PlainTable>
        </section>)}
    </section>
  );
}
