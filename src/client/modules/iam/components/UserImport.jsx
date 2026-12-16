import Truncate from '../../../platform/design/Truncate.jsx';
import PlainTable from '../../../platform/list/TableTools.jsx';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { authHeaders } from '../../../platform/api/index.js';
import { toCsv } from '../../../platform/format.js';
import { downloadCsv } from '../../core/pages/ui.jsx';
import { importTemplateUrl, importUsers } from '../api/users.js';
import { queryKeys } from '../../../platform/query/keys.js';
import { useT } from '../../../platform/i18n/index.js';

/**
 * Bulk import of users from a CSV file (FR-04): choose or paste the file, check it (nothing is written), read the row-level problems,
 * then import. A file with any wrong row is refused whole unless "only the valid rows" is ticked. Excel files are added with the
 * Excel engine of part 04.13; until then save the sheet as CSV.
 */
export default function UserImport({ onClose, onDone }) {
  const t = useT('iam');
  const qc = useQueryClient();
  const [text, setText] = useState('');
  const [fileName, setFileName] = useState('');
  const [check, setCheck] = useState(null);
  const [skipInvalid, setSkip] = useState(false);
  const [invite, setInvite] = useState(true);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(null);

  const reset = () => { setCheck(null); setProblem(null); };
  const pick = async (file) => {
    if (!file) return;
    setFileName(file.name);
    setText(await file.text());
    reset();
  };
  const run = async (mode) => {
    setBusy(true);
    setProblem(null);
    try {
      const out = await importUsers(text, { mode, skipInvalid, invite });
      if (mode === 'validate') setCheck(out);
      else {
        await qc.invalidateQueries({ queryKey: queryKeys.iam.all });
        onDone(t('feedback.users', { created: out.created, detail: invite ? t('detail.sentCount', { count: out.invited, failed: out.inviteFailed.length ? t('detail.unsent', { count: out.inviteFailed.length }) : '' }) : '', extra: out.invalid ? t('detail.skipped', { count: out.invalid }) : '' }));
        setText(''); setFileName(''); setCheck(null);
        onClose();
      }
    } catch (err) {
      setProblem({ message: err.message, details: err.details ?? [], correlationId: err.correlationId });
    } finally {
      setBusy(false);
    }
  };
  const template = async () => {
    const res = await fetch(importTemplateUrl, { headers: authHeaders() });
    downloadCsv('users-import-template.csv', await res.text());
  };
  const errorsCsv = () => downloadCsv('users-import-errors.csv', toCsv(['Row', 'Field', 'Problem'], check.errors.map((e) => [e.row, e.field, e.message])));

  return (
    <div>
      <h2 id="import-title"><Truncate lines={2} text={t('userImport.importUsersFromA')} /></h2>
      <p className="muted">{t('userImport.onePersonPerRow')}</p>
      <div className="actions">
        <button type="button" className="btn" onClick={template}><Truncate text={t('userImport.downloadTheTemplate')} /></button>
      </div>
      <label className="field"><span>{t('userImport.csvFile')}</span><input type="file" accept=".csv,text/csv" onChange={(e) => pick(e.target.files?.[0])} data-testid="import-file" /></label>
      <label className="field"><span>{t('userImport.orPasteTheRows')}{fileName ? t('detail.loaded', { fileName }) : ''}</span>
        <textarea rows="6" value={text} onChange={(e) => { setText(e.target.value); setFileName(''); reset(); }} data-testid="import-text" spellCheck="false" />
      </label>
      {problem && (
        <p className="field-error" role="alert" data-testid="import-problem">
          {problem.message}{problem.correlationId && <>{' '}{t('userImport.correlationId')}{' '}<code>{problem.correlationId}</code>)</>}
        </p>
      )}
      {check && (
        <div data-testid="import-summary">
          <p role="status"><strong>{check.valid}</strong>{' '}{t('userImport.ofRowsAreReady', { total: check.total ?? '' })}{check.invalid ? t('feedback.issues', { invalid: check.invalid }) : ''}{t('userImport.nothingHasBeenImported')}</p>
          {check.errors.length > 0 && (
            <>
              <PlainTable title={t('userImport.problemsFoundByRow')} rows={check.errors} columns={[
                { key: 'row', label: t('userImport.row'), type: 'number' },
                { key: 'field', label: t('userImport.field') },
                { key: 'message', label: t('userImport.problem') },
              ]}>
                {(e, i) => (
                  <tr key={i} data-testid="import-error">
                    <td data-label={t('userImport.row')}><Truncate text={e.row} /></td>
                    <td data-label={t('roles.field')}><Truncate text={e.field} /></td>
                    <td data-label={t('userImport.problem')}><Truncate lines={2} text={e.message} /></td>
                  </tr>
                )}
              </PlainTable>
              <button type="button" className="btn btn-small" onClick={errorsCsv}><Truncate text={t('userImport.downloadTheProblemsAs')} /></button>
              <label className="field"><span><input type="checkbox" checked={skipInvalid} onChange={(e) => setSkip(e.target.checked)} />{' '}{t('userImport.importOnlyTheValid')}</span></label>
            </>
          )}
          <label className="field"><span><input type="checkbox" checked={invite} onChange={(e) => setInvite(e.target.checked)} />{' '}{t('userImport.sendInvitationsAfterImporting')}</span></label>
        </div>
      )}
      <div className="actions">
        <button type="button" className="btn" onClick={onClose}><Truncate text={t('userImport.close')} /></button>
        <button type="button" className="btn" disabled={busy || !text.trim()} onClick={() => run('validate')}><Truncate text={busy && !check ? t('userImport.checking') : t('userImport.checkTheFile')} /></button>
        <button type="button" className="btn btn-primary" disabled={busy || !check || check.valid === 0 || (check.errors.length > 0 && !skipInvalid)} onClick={() => run('commit')}><Truncate text={busy && check ? t('userImport.importing') : t('detail.import', { count: check ? (skipInvalid ? check.valid : check.total) : '' })} /></button>
      </div>
    </div>
  );
}
