import { useEffect, useRef, useState } from 'react';
import { EmptyState, ErrorState, Skeleton } from '../../platform/feedback/states.jsx';
import { downloadWorkbookUrl, importWorkbook, useDecideChange, useMissingKeys, usePendingChanges, useProposeChanges, useTextHistory, useTranslationList } from '../../platform/i18n/api.js';
import { authHeaders } from '../../platform/api/index.js';
import { formatDateTime } from '../../platform/format.js';
import { Field, FormDialog, Pager, errorInfo, usePageTitle } from '../core/pages/ui.jsx';
import Icon from '../../platform/design/Icon.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';

// Translations (part 03.09, FR-02; Telugu from 166.3): the text of the screens and messages in English, Hindi and Telugu. Find a text, change its wording (a request that another
// system administrator approves), send the strings to a translator as a workbook and read the translated one back, and see what has no Hindi yet.

const SHOW = [['all', 'All texts'], ['missing', 'Missing in Hindi'], ['missing-te', 'Missing in Telugu'], ['overridden', 'Changed by the company']];
const LANG_NAME = { en: 'English', hi: 'Hindi', te: 'Telugu' };
const SIZES = [25, 50, 100];

function EditDialog({ row, dialogRef, onDone }) {
  const t = useT('uix');
  const propose = useProposeChanges();
  const history = useTextHistory(row?.namespace, row?.key);
  const [error, setError] = useState(null);
  if (!row) return <dialog ref={dialogRef} className="dialog" aria-label={t('translations.changeWording')} />;
  const submit = (data) => {
    const changes = [];
    for (const lang of ['en', 'hi', 'te']) {
      const text = String(data.get(lang) ?? '');
      if (text !== (row[lang] ?? '') && text.trim() !== '') changes.push({ namespace: row.namespace, key: row.key, lang, text });
    }
    if (changes.length === 0) { setError({ form: 'Nothing is different from the text in force.', fields: {} }); return; }
    setError(null);
    propose.mutate({ changes, reason: String(data.get('reason') ?? '') }, {
      onSuccess: (req) => { dialogRef.current?.close(); onDone(`Change to ${row.namespace}.${row.key} requested (request ${req.id}). Another system administrator must approve it before it applies.`); },
      onError: (e) => setError(errorInfo(e)),
    });
  };
  const revert = (lang) => propose.mutate({ changes: [{ namespace: row.namespace, key: row.key, lang, text: null }], reason: 'Back to the standard wording' }, {
    onSuccess: (req) => { dialogRef.current?.close(); onDone(`Return to the standard ${LANG_NAME[lang]} wording of ${row.namespace}.${row.key} requested (request ${req.id}).`); },
    onError: (e) => setError(errorInfo(e)),
  });
  return (
    <FormDialog dialogRef={dialogRef} title={`Change ${row.namespace}.${row.key}`} onSubmit={submit} error={error} busy={propose.isPending} submitLabel="Request change">
      <p className="muted small">{t('translations.keepEvery')}{' '}<code>{'{placeholder}'}</code>{' '}{t('translations.exactlyAsInThe')}</p>
      <Field label={t('translations.english')} name="en" error={error}><textarea name="en" rows={3} defaultValue={row.en} maxLength={2000} lang="en" /></Field>
      <Field label={t('translations.हनदHindi')} name="hi" error={error}><textarea name="hi" rows={3} defaultValue={row.hi ?? ''} maxLength={2000} lang="hi" /></Field>
      <Field label={t('translations.తలగTelugu')} name="te" error={error}><textarea name="te" rows={3} defaultValue={row.te ?? ''} maxLength={2000} lang="te" /></Field>
      {(row.enOverridden || row.hiOverridden || row.teOverridden) && (
        <p className="small">{t('translations.changedByTheCompany')}{' '}{row.enOverridden && <button type="button" className="btn btn-small" onClick={() => revert('en')}>{t('translations.backToStandardEnglish')}</button>} {row.hiOverridden && <button type="button" className="btn btn-small" onClick={() => revert('hi')}>{t('translations.backToStandardHindi')}</button>} {row.teOverridden && <button type="button" className="btn btn-small" onClick={() => revert('te')}>{t('translations.backToStandardTelugu')}</button>}</p>
      )}
      {history.data?.length > 0 && (
        <details><summary>{t('translations.historyOfThisText')}</summary>
          <ol className="history">{history.data.map((a) => <li key={a.id}><strong>{a.actor}</strong> <span className="muted">{formatDateTime(a.at)}</span> {a.reason && <em>{a.reason}</em>}{a.hi[1] !== undefined && <div lang="hi">{a.hi[0] ?? '-'} → {a.hi[1]}</div>}{a.te?.[1] !== undefined && <div lang="te">{a.te[0] ?? '-'} → {a.te[1]}</div>}{a.en[1] !== undefined && <div>{a.en[0] ?? '-'} → {a.en[1]}</div>}</li>)}</ol>
        </details>
      )}
    </FormDialog>
  );
}

function Pending({ me }) {
  const t = useT('uix');
  const pending = usePendingChanges();
  const decide = useDecideChange();
  const [comment, setComment] = useState({});
  if (!pending.data || pending.data.length === 0) return null;
  return (
    <section aria-labelledby="tr-pending"><h2 id="tr-pending">{t('translations.changesWaitingForApproval')}</h2>
      <table className="grid" aria-label={t('translations.changesWaitingForApproval')}>
        <thead><tr><th>{t('translations.change')}</th><th>{t('translations.requestedBy')}</th><th>{t('translations.reason')}</th><th>{t('translations.decision')}</th></tr></thead>
        <tbody>
          {pending.data.map((p) => (
            <tr key={p.id}>
              <td data-label="Change">{p.changes.slice(0, 5).map((c) => <div key={`${c.namespace}.${c.key}.${c.lang}`}><code>{c.namespace}.{c.key}</code> ({c.lang}): <span lang={c.lang}>{c.text ?? t('translations.standardWording')}</span></div>)}{p.changes.length > 5 && <div className="muted">{t('translations.andMore', { v: p.changes.length - 5 })}</div>}</td>
              <td data-label="Requested by">{p.requestedBy}</td>
              <td data-label="Reason">{p.reason}</td>
              <td data-label="Decision">
                {p.requestedBy === me ? <span className="muted">{t('translations.waitingForAnotherAdministrator')}</span> : (
                  <>
                    <input aria-label={`Comment for request ${p.id}`} placeholder={t('translations.commentNeededToReject')} value={comment[p.id] ?? ''} onChange={(e) => setComment({ ...comment, [p.id]: e.target.value })} />
                    <button type="button" className="btn btn-small btn-primary" disabled={decide.isPending} onClick={() => decide.mutate({ id: p.id, action: 'approve', comment: comment[p.id] || 'Approved' })}>{t('translations.approve')}</button>
                    <button type="button" className="btn btn-small btn-danger" disabled={decide.isPending} onClick={() => decide.mutate({ id: p.id, action: 'reject', comment: comment[p.id] ?? '' })}>{t('translations.reject')}</button>
                    {decide.isError && decide.variables?.id === p.id && <span className="field-error" role="alert">{errorInfo(decide.error).form}</span>}
                  </>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

export default function TranslationsPage({ session }) {
  const tt = useT('uix');
  usePageTitle(tt('translations.translations'));
  const [q, setQ] = useState('');
  const [namespace, setNamespace] = useState('');
  const [show, setShow] = useState('all');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [notice, setNotice] = useState('');
  const [editing, setEditing] = useState(null);
  const [upload, setUpload] = useState(null);
  const [uploadError, setUploadError] = useState(null);
  const [reason, setReason] = useState('');
  const dialog = useRef(null);
  const file = useRef(null);
  const [needle, setNeedle] = useState('');
  useEffect(() => { const t = setTimeout(() => { setNeedle(q); setPage(1); }, 250); return () => clearTimeout(t); }, [q]);
  const list = useTranslationList({ q: needle, namespace, show: show === 'missing-te' ? 'missing' : show, ...(show === 'missing-te' ? { lang: 'te' } : {}), page, pageSize });
  const missing = useMissingKeys();
  const forbidden = list.error?.status === 403;

  const download = async () => {
    const res = await fetch(downloadWorkbookUrl, { headers: { ...authHeaders(), 'x-correlation-id': globalThis.crypto.randomUUID() } });
    if (!res.ok) { setNotice('The workbook could not be prepared.'); return; }
    const url = URL.createObjectURL(await res.blob());
    Object.assign(document.createElement('a'), { href: url, download: 'translations.xlsx' }).click();
    URL.revokeObjectURL(url);
  };
  const pickFile = async (f) => {
    setUploadError(null);
    if (!f) return;
    try { setUpload({ file: f, preview: await importWorkbook(f) }); } catch (e) { setUpload(null); setUploadError(e); }
  };
  const sendFile = async () => {
    try {
      const out = await importWorkbook(upload.file, { commit: true, reason });
      setNotice(`The file was sent as request ${out.request.id} (${out.changes} texts). Another system administrator must approve it before it applies.`);
      setUpload(null); setReason('');
    } catch (e) { setUploadError(e); }
  };

  if (forbidden) return <div className="state" role="alert" data-testid="no-permission"><h2><Icon name="erp.state.locked" size={20} />{' '}{tt('translations.youDoNotHave')}</h2><p>{tt('translations.thisNeedsTheUi')}</p></div>;
  const total = missing.data?.perNamespace?.reduce((n, x) => n + x.total, 0) ?? 0;
  const done = missing.data?.perNamespace?.reduce((n, x) => n + x.translated, 0) ?? 0;
  return (
    <section aria-labelledby="tr-title" data-testid="translations">
      <PageHeader id="tr-title" title={tt('translations.translations')} subtitle={tt('translations.theTextOfThe')} />
      {notice && <p role="status" className="notice" data-testid="tr-notice">{notice}</p>}
      {missing.data && (
        <p data-testid="tr-coverage"><strong>{done}</strong>{' '}{tt('translations.of')}{' '}<strong>{total}</strong>{' '}{tt('translations.textsHaveHindi')}{' '}{missing.data.missing.length > 0 ? <>{tt('translations.missingUseMissingIn', { missingCount: missing.data.missing.length ?? '' })}</> : tt('translations.nothingIsMissing')}{missing.data.placeholders.length > 0 && ` ${missing.data.placeholders.length} Hindi text(s) lack a {placeholder} of the English.`}</p>
      )}
      {missing.data?.telugu && (
        <p data-testid="tr-coverage-te"><strong>{total - missing.data.telugu.missing}</strong>{' '}{tt('translations.of')}{' '}<strong>{total}</strong>{' '}{tt('translations.textsHaveTeluguThe')}</p>
      )}
      <Pending me={session?.user} />
      <div className="srch-tools">
        <label className="field field-inline"><span>{tt('translations.search')}</span><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={tt('translations.aWordOrA')} /></label>
        <label className="field field-inline"><span>{tt('translations.area')}</span><select value={namespace} onChange={(e) => { setNamespace(e.target.value); setPage(1); }}><option value="">{tt('translations.allAreas')}</option>{(list.data?.namespaces ?? []).map((n) => <option key={n} value={n}>{n}</option>)}</select></label>
        <label className="field field-inline"><span>{tt('translations.show')}</span><select value={show} onChange={(e) => { setShow(e.target.value); setPage(1); }}>{SHOW.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
        <label className="field field-inline"><span>{tt('translations.perPage')}</span><select value={pageSize} onChange={(e) => { setPageSize(Number(e.target.value)); setPage(1); }}>{SIZES.map((n) => <option key={n} value={n}>{n}</option>)}</select></label>
        <button type="button" className="btn" onClick={download}><Icon name="erp.action.export" size={16} />{' '}{tt('translations.exportForTranslatorsXlsx')}</button>
        <button type="button" className="btn" onClick={() => file.current?.click()}><Icon name="erp.action.import" size={16} />{' '}{tt('translations.importTranslatedFile')}</button>
        <input ref={file} type="file" accept=".xlsx" className="visually-hidden" tabIndex={-1} aria-label={tt('translations.translatedWorkbook')} onChange={(e) => { pickFile(e.target.files?.[0]); e.target.value = ''; }} />
      </div>
      {uploadError && <div role="alert" className="state state-error"><p>{uploadError.message}</p>{uploadError.correlationId && <p className="muted small">{tt('translations.correlationId')}{' '}<code>{uploadError.correlationId}</code></p>}</div>}
      {upload && (
        <div className="card" data-testid="tr-import">
          <h2>{tt('translations.import', { name: upload.file.name ?? '' })}</h2>
          <p>{tt('translations.rowsRead', { rows: upload.preview.rows ?? '' })}{' '}<strong>{upload.preview.changes}</strong>{' '}{tt('translations.textSWouldChange')}{upload.preview.errors.length > 0 && <>, <strong>{upload.preview.errors.length}</strong>{' '}{tt('translations.problemS')}</>}.</p>
          {upload.preview.errors.length > 0 && <ul>{upload.preview.errors.slice(0, 10).map((e, i) => <li key={i}>{tt('translations.row', { line: e.line ?? '' })}: {e.message}</li>)}</ul>}
          {upload.preview.errors.length === 0 && upload.preview.changes > 0 && (
            <>
              <label className="field"><span>{tt('translations.reason')}</span><input value={reason} onChange={(e) => setReason(e.target.value)} minLength={5} maxLength={500} /></label>
              <button type="button" className="btn btn-primary" disabled={reason.trim().length < 5} onClick={sendFile}>{tt('translations.requestTheseChanges')}</button>
            </>
          )}
          {upload.preview.errors.length === 0 && upload.preview.changes === 0 && <p className="muted">{tt('translations.nothingInTheFile')}</p>}
          <button type="button" className="btn" onClick={() => setUpload(null)}>{tt('translations.cancel')}</button>
        </div>
      )}
      {list.isPending && <Skeleton label={tt('translations.loadingTheTexts')} rows={5} />}
      {list.isError && !forbidden && <ErrorState title={tt('translations.theTextsCouldNot')} error={list.error} onRetry={() => list.refetch()} />}
      {list.data && list.data.rows.length === 0 && <EmptyState title={tt('translations.noTextMatches')} message={show === 'missing' ? tt('translations.everyTextHasHindi') : show === 'missing-te' ? tt('translations.everyTextHasTelugu') : tt('translations.changeTheSearchOr')} action={show !== 'all' || needle || namespace ? { label: 'Clear filters', onClick: () => { setQ(''); setNamespace(''); setShow('all'); } } : null} />}
      {list.data && list.data.rows.length > 0 && (
        <>
          <div className="table-wrap" tabIndex={0} role="region" aria-label={tt('translations.texts')}>
            <table className="grid">
              <thead><tr><th>{tt('translations.key')}</th><th>{tt('translations.english')}</th><th>हिन्दी</th><th>తెలుగు</th><th><span className="sr-only">{tt('translations.actions')}</span></th></tr></thead>
              <tbody>
                {list.data.rows.map((r) => (
                  <tr key={`${r.namespace}.${r.key}`}>
                    <th scope="row" data-label="Key"><code>{r.namespace}.{r.key}</code></th>
                    <td data-label="English" lang="en">{r.en}{r.enOverridden && <span className="muted small">{' '}{tt('translations.changed')}</span>}</td>
                    <td data-label="Hindi" lang="hi">{r.hi || <em className="muted" lang="en">{tt('translations.missing')}</em>}{r.hiOverridden && <span className="muted small" lang="en">{' '}{tt('translations.changed')}</span>}</td>
                    <td data-label="Telugu" lang="te">{r.te || <em className="muted" lang="en">{tt('translations.missing')}</em>}{r.teOverridden && <span className="muted small" lang="en">{' '}{tt('translations.changed')}</span>}</td>
                    <td><button type="button" className="btn btn-small" onClick={() => { setEditing(r); setTimeout(() => dialog.current?.showModal(), 0); }} aria-label={`Change ${r.namespace}.${r.key}`}>{tt('translations.change')}</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager meta={list.data.meta} page={page} setPage={setPage} noun="texts" />
        </>
      )}
      <EditDialog key={editing ? `${editing.namespace}.${editing.key}` : 'none'} row={editing} dialogRef={dialog} onDone={(m) => { setNotice(m); setEditing(null); }} />
    </section>
  );
}
