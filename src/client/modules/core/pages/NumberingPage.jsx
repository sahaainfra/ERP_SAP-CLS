import { EmptyState } from '../../../platform/feedback/states.jsx';
import CollectionTable from '../components/CollectionTable.jsx';
import './setup.css';
import Truncate from '../../../platform/design/Truncate.jsx';
import { flushSync } from 'react-dom';
import { useRef, useState } from 'react';
import {
  useCreateDocType, useCreateSeries, useDocumentTypes, useNumberSeries, useRequestSeriesChange,
} from '../api/index.js';
import { formatNumber, formatProblems } from '../../../../shared/numbering.js';
import { Field, FormDialog, QueryState, can, errorInfo, useOneAtATime, usePageTitle } from './ui.jsx';
import PageHeader from '../../../platform/design/PageHeader.jsx';
import { useT } from '../../../platform/i18n/index.js';

import './NumberingPage.css';

const typesDataFields = [
  { key: 'code', label: 'numbering.code' },
  { key: 'name', label: 'numbering.name' },
  { key: 'module', label: 'numbering.module' },
  { key: 'retentionClass', label: 'numbering.retention' },
  { key: 'statutory', label: 'numbering.statutory', type: 'boolean' },
  { key: 'assignAt', label: 'numbering.numberAssigned', type: 'status' },
];
const seriesDataFields = [
  { key: 'docType', label: 'numbering.type' },
  { key: 'name', label: 'numbering.name' },
  { key: 'format', label: 'numbering.format' },
  { key: 'resetRule', label: 'numbering.restart', type: 'status' },
  { key: 'gapFree', label: 'numbering.gapFree', type: 'boolean' },
  { key: 'issued', label: 'numbering.issued', type: 'number' },
  { key: 'nextNumber', label: 'numbering.nextNumber', type: 'number' },
];

const EMPTY_SERIES = { docType: '', prefix: '', format: '{PREFIX}/{FY}/{SEQ:6}', resetRule: 'financial_year', gapFree: false };
const RESETS = [['never', 'Never'], ['financial_year', 'Every financial year'], ['monthly', 'Every month']];
const ASSIGN = [['create', 'When created'], ['submit', 'When submitted'], ['approval', 'When approved']];

/** The same formatter the server uses, fed sample values, so the preview cannot differ from an issued number. */
function livePreview(format, prefix, resetRule, statutory) {
  const problems = formatProblems(format, { resetRule, statutory, sample: { prefix } });
  if (problems.length) return { problems, text: null };
  try {
    const text = formatNumber(format, { prefix, branch: 'MUM', project: 'P001', fy: '2026-27', date: '2026-10-30', seq: 1 });
    return { problems: [], text };
  } catch (err) {
    return { problems: [err.message], text: null };
  }
}

export default function NumberingPage({ session }) {
  const tt = useT('core');
  usePageTitle(tt('numbering.documentTypesNumbering'));
  const types = useDocumentTypes();
  const series = useNumberSeries();
  const createType = useCreateDocType();
  const createSeries = useCreateSeries();
  const requestChange = useRequestSeriesChange();
  const canConfigure = can(session, 'core.numbering.configure');
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');
  const [target, setTarget] = useState(null);
  const [initial, setInitial] = useState(EMPTY_SERIES);
  const [draft, setDraft] = useState(EMPTY_SERIES);
  const [formKey, setFormKey] = useState(0);
  const once = useOneAtATime();
  const typeDialog = useRef(null);
  const seriesDialog = useRef(null);
  const changeDialog = useRef(null);

  const statutory = Boolean(types.data?.find((t) => t.code === draft.docType)?.statutory) || draft.gapFree;
  const preview = livePreview(draft.format, draft.prefix, draft.resetRule, statutory);

  const open = (dialog, t = null) => {
    // Mount the fresh defaults before native dialog autofocus and dirty checking run.
    flushSync(() => {
      setError(null);
      setTarget(t);
      const defaults = t?.series ?? { ...EMPTY_SERIES, docType: types.data?.[0]?.code ?? '' };
      setInitial(defaults);
      setDraft(defaults);
      setFormKey((key) => key + 1);
    });
    dialog.current?.showModal();
  };
  const run = once(async (fn, dialog, done) => {
    const submittedDialog = dialog.current;
    setError(null);
    try {
      await fn();
      submittedDialog.close();
      setNotice(done);
    } catch (err) {
      if (submittedDialog.open && submittedDialog === dialog.current) setError(errorInfo(err));
    }
  });
  const draftFields = (
    <>
      <Field label={tt('numbering.prefix')} name="prefix" error={error}><input name="prefix" defaultValue={initial.prefix} onChange={(e) => setDraft({ ...draft, prefix: e.target.value })} maxLength={12} /></Field>
      <Field label={tt('numbering.format')} name="format" error={error} hint={tt('ui.tokensPrefixBranchProjectFyFys')}>
        <input name="format" defaultValue={initial.format} onChange={(e) => setDraft({ ...draft, format: e.target.value })} maxLength={60} />
      </Field>
      <Field label={tt('numbering.restartNumbering')} name="resetRule" error={error}>
        <select name="resetRule" defaultValue={initial.resetRule} onChange={(e) => setDraft({ ...draft, resetRule: e.target.value })}>{RESETS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
      </Field>
      <label className="check"><input type="checkbox" name="gapFree" defaultChecked={initial.gapFree} onChange={(e) => setDraft({ ...draft, gapFree: e.target.checked })} />{' '}{tt('numbering.gapFreeNoNumber')}</label>
      <div className="preview" aria-live="polite" data-testid="number-preview">
        {preview.text ? <>{tt('numbering.example')}{' '}<code>{preview.text}</code></> : preview.problems.map((p) => <p key={p} className="field-error">{p}</p>)}
      </div>
    </>
  );

  return (
    <section data-setup-page="" className="numbering-page" aria-labelledby="page-title">
      <nav aria-label={tt('numbering.breadcrumb')} className="breadcrumb">{tt('numbering.administrationConfigurationDocumentTypes')}</nav>
      <PageHeader id="page-title" title={tt('numbering.documentTypesNumbering')} actions={<><button type="button" className="btn" disabled={!canConfigure} onClick={() => open(typeDialog)}><Truncate text={tt('numbering.addDocumentType')} /></button><button type="button" className="btn btn-primary" disabled={!canConfigure || !types.data?.length} onClick={() => open(seriesDialog)}><Truncate text={tt('numbering.addNumberSeries')} /></button></>} subtitle={<>{tt('numbering.aSeriesTurnsA')}{' '}<code>{'{PREFIX}/{PROJECT}/{FY}/{SEQ:6}'}</code>{' '}{tt('numbering.intoDocumentNumbersGap')}</>} />
      <p role="status" className="notice">{notice}</p>

      <QueryState query={types} what={tt('ui.documentTypes')} permission="core.numbering.view" />
      {types.data && (
        <CollectionTable t={tt} title={tt('numbering.documentTypes')} rows={types.data}
          fields={typesDataFields}>
          {(t) => (
              <tr key={t.id} data-testid={`type-${t.code}`}>
                <td data-label={tt('numbering.code')}><code>{t.code}</code></td><td data-label={tt('numbering.name')}><Truncate text={t.name} /></td><td data-label={tt('numbering.module')}>{t.module}</td>
                <td data-label={tt('numbering.retention')}>{t.retentionClass}</td><td data-label={tt('numbering.statutory')}>{t.statutory ? tt('numbering.yes') : tt('numbering.no')}</td>
                <td data-label={tt('numbering.numberAssigned')}>{ASSIGN.find(([v]) => v === t.assignAt)?.[1]}</td>
              </tr>
            )}
        </CollectionTable>
      )}

      <h2>{tt('numbering.numberSeries')}</h2>
      <QueryState query={series} what={tt('ui.numberSeries')} permission="core.numbering.view" />
      {series.data && series.data.length === 0 && <EmptyState title={tt('numbering.noSeriesYet')} message={tt('numbering.addASeriesSo')} />}
      {series.data?.length > 0 && (
        <CollectionTable t={tt} title={tt('numbering.numberSeries')} rows={series.data}
          fields={seriesDataFields} actions={tt('ui.actions')}>
          {(s) => (
              <tr key={s.id} data-testid={`series-${s.id}`}>
                <td data-label={tt('numbering.type')}><code>{s.docType}</code></td><td data-label={tt('numbering.name')}><Truncate text={s.name} /></td><td data-label={tt('numbering.format')}><code>{s.format}</code></td>
                <td data-label={tt('numbering.restart')}>{RESETS.find(([v]) => v === s.resetRule)?.[1]}</td><td data-label={tt('numbering.gapFree')}>{s.gapFree ? tt('numbering.yes') : tt('numbering.no')}</td>
                <td data-label={tt('numbering.issued')} className="num">{s.issued}</td>
                <td data-label={tt('numbering.nextNumber')}>{s.nextNumber ? <code>{s.nextNumber}</code> : <span className="muted" title={s.previewNote ?? ''}>{tt('numbering.needsProjectOrDate')}</span>}</td>
                <td>{canConfigure && <button type="button" className="link" aria-label={`Request a change to series ${s.name}`} onClick={() => open(changeDialog, { series: s })}>{s.used ? tt('numbering.requestChange') : tt('numbering.change')}</button>}</td>
              </tr>
            )}
        </CollectionTable>
      )}

      <FormDialog key={`type-${formKey}`} dialogRef={typeDialog} title={tt('numbering.addDocumentType')} error={error} busy={createType.isPending}
        onSubmit={(f) => run(() => createType.mutateAsync({ code: String(f.get('code')), name: String(f.get('name')), module: String(f.get('module')), statutory: f.get('statutory') === 'on', retentionClass: String(f.get('retentionClass')), assignAt: String(f.get('assignAt')), reason: String(f.get('reason')) }), typeDialog, 'Document type added.')}>
        <Field label={tt('numbering.code')} name="code" error={error}><input name="code" required /></Field>
        <Field label={tt('numbering.name')} name="name" error={error}><input name="name" required /></Field>
        <Field label={tt('numbering.module')} name="module" error={error}><input name="module" required placeholder={tt('numbering.fin')} /></Field>
        <Field label={tt('numbering.retention')} name="retentionClass" error={error}><select name="retentionClass" defaultValue="standard"><option value="permanent">{tt('numbering.permanent')}</option><option value="statutory">{tt('numbering.statutory2')}</option><option value="standard">{tt('numbering.standard')}</option><option value="short">{tt('numbering.short')}</option></select></Field>
        <Field label={tt('numbering.numberAssigned')} name="assignAt" error={error}><select name="assignAt" defaultValue="create">{ASSIGN.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
        <label className="check"><input name="statutory" type="checkbox" />{' '}{tt('numbering.statutoryDocument')}</label>
      </FormDialog>

      <FormDialog key={`series-${formKey}`} dialogRef={seriesDialog} title={tt('numbering.addNumberSeries')} error={error} busy={createSeries.isPending}
        onSubmit={(f) => run(() => createSeries.mutateAsync({ docType: draft.docType, name: String(f.get('name')), prefix: draft.prefix, format: draft.format, resetRule: draft.resetRule, gapFree: draft.gapFree, reason: String(f.get('reason')) }), seriesDialog, 'Number series added.')}>
        <Field label={tt('numbering.documentType')} name="docType" error={error}>
          <select name="docType" defaultValue={initial.docType} onChange={(e) => setDraft({ ...draft, docType: e.target.value })}>{(types.data ?? []).map((t) => <option key={t.code} value={t.code}>{t.code} - {t.name}</option>)}</select>
        </Field>
        <Field label={tt('numbering.seriesName')} name="name" error={error}><input name="name" required minLength={2} /></Field>
        {draftFields}
      </FormDialog>

      <FormDialog key={`change-${formKey}`} dialogRef={changeDialog} title={target ? tt('numbering.changeNamedSeries', { name: target.series.name }) : ''} error={error} busy={requestChange.isPending} submitLabel={tt('ui.sendRequest')}
        onSubmit={(f) => run(() => requestChange.mutateAsync({ id: target.series.id, changes: { prefix: draft.prefix, format: draft.format, resetRule: draft.resetRule, gapFree: draft.gapFree }, reason: String(f.get('reason')) }), changeDialog, 'Change request sent for approval.')}>
        <p className="muted">{tt('numbering.changesToASeries')}</p>
        {draftFields}
      </FormDialog>
    </section>
  );
}
