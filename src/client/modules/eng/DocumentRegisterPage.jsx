import { useEngLabels } from './useEngLabels.js';
import Truncate from '../../platform/design/Truncate.jsx';
import './eng-pages.css';
import { useEffect, useState } from 'react';
import AuditListFilters from '../core/pages/AuditListFilters.jsx';
import { useAuditListLocation } from '../core/pages/useAuditListLocation.js';
import Icon from '../../platform/design/Icon.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { formatDate } from '../../platform/format.js';
import { LookupField } from '../../platform/forms/LookupField.jsx';
import { authHeaders, bulkSheet, documentsUrl, downloadTemplate, downloadZip, useApplyTemplate, useCreateFolder, useDocTypes, useDocuments, useFolders } from '../../platform/documents/api.js';
import { Field, Link, can, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { LEVELS, STATUS, docLink } from './documents-common.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';

// Document Register (part 04.10, section 7.1): the folders of a project on the left, the documents in them on the right, with filters, saved-looking choices in the address of the page, bulk
// download as a zip, an Excel sheet that registers many at once, and the export of what is listed. Only what the person may see is listed (a confidential document is not even counted).
const EMPTY = { status: '', docType: '', confidentiality: '', q: '', expiring: '', checkedOut: false, sort: 'newest' };
const PAGE = 25;

function Tree({ nodes, chosen, onChoose }) {
  const t = useT('eng');
  const kids = (parent) => nodes.filter((n) => (n.parentId ?? null) === parent);
  const walk = (parent) => <ul>{kids(parent).map((n) => (
    <li key={n.id}><button type="button" className={`btn btn-small${chosen === n.id ? ' btn-primary' : ''}`} aria-pressed={chosen === n.id} onClick={() => onChoose(chosen === n.id ? null : n.id)} data-testid={`folder-${n.id}`}>{n.name} <span className="muted small">{n.documents}</span></button>{kids(n.id).length > 0 && walk(n.id)}</li>))}</ul>;
  return <nav className="doc-tree" aria-label={t('documentRegister.folders')}>{walk(null)}</nav>;
}

function BulkDialog({ onClose, onDone }) {
  const t = useT('eng');
  const [file, setFile] = useState(null);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const run = async (commit) => { setBusy(true); setError(''); try { const out = await bulkSheet(file, commit); setResult({ ...out, commit }); if (commit) onDone(out); } catch (e) { setError(e.message); } finally { setBusy(false); } };
  return (
    <section className="card" aria-label={t('documentRegister.registerManyDocuments')} data-testid="bulk-dialog">
      <div className="wf-inline"><h2><Truncate text={t('documentRegister.registerManyDocuments')} lines={2} /></h2><button type="button" className="btn btn-small" onClick={onClose}><Truncate text={t('documentRegister.close')} /></button></div>
      <p className="muted">{t('documentRegister.fillOneRowFor')}</p>
      <button type="button" className="btn" onClick={downloadTemplate}><Truncate text={t('documentRegister.downloadTheSheet')} /></button>
      <label className="field"><span>{t('documentRegister.yourSheetXlsx')}</span><input type="file" disabled={busy} accept=".xlsx" data-testid="bulk-file" onChange={(e) => { setFile(e.target.files?.[0] ?? null); setResult(null); }} /></label>
      <div className="actions"><button type="button" className="btn" disabled={!file || busy} onClick={() => run(false)}><Truncate text={t('documentRegister.checkTheSheet')} /></button><button type="button" className="btn btn-primary" disabled={!file || busy || !result || result.commit || result.problems > 0 && result.rows.every((r) => !r.ok)} onClick={() => run(true)}><Truncate text={t('documentRegister.registerTheCorrectRows')} /></button></div>
      {error && <p role="alert" className="error" data-testid="bulk-error">{error}</p>}
      {result && (
        <div data-testid="bulk-result">
          <p role="status">{result.commit ? t('engDetail.registered', { a: result.created }) : t('engDetail.correct', { a: result.rows.filter((r) => r.ok).length })}{result.problems ? t('engDetail.issues', { a: result.problems }) : ''}</p>
          <ul>{result.rows.map((r) => <li key={r.line}>{t('documentRegister.row', { line: r.line ?? '' })}: {r.title || t('documentRegister.noTitle')} {r.ok ? (r.docNo ? `registered as ${r.docNo}` : t('documentRegister.isCorrect')) : <span className="error">{r.problems.join(' ')}</span>}</li>)}</ul>
        </div>)}
    </section>
  );
}

export default function DocumentRegisterPage({ session }) {
  const tt = useT('eng');
  const statusLabels = useEngLabels(STATUS);
  const levelsLabels = useEngLabels(LEVELS);
  usePageTitle(tt('documentRegister.documentRegister'));
  const [picked, setPicked] = useState([]);
  const { page, setPage, update, value } = useAuditListLocation();
  const project = value('projectId');
  const folder = Number(value('folderId')) || null;
  const filters = Object.fromEntries(Object.entries(EMPTY).map(([key, fallback]) => [key, key === 'checkedOut' ? value(key) === 'true' : value(key) || fallback]));
  const scope = { ...filters, projectId: project, folderId: folder, includeSub: folder ? 1 : '' };
  const [exporting, setExporting] = useState(false);
  const [bulk, setBulk] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState(null);
  const [newFolder, setNewFolder] = useState('');
  const types = useDocTypes();
  const tree = useFolders(project ? Number(project) : null);
  const manage = can(session, 'doc.document.manage');
  const list = useDocuments({ ...scope, limit: PAGE, offset: (page - 1) * PAGE });
  const template = useApplyTemplate();
  const mkFolder = useCreateFolder();

  const d = list.isPlaceholderData ? undefined : list.data;
  const pages = d ? Math.max(1, Math.ceil(d.total / PAGE)) : 1;
  useEffect(() => {
    if (d && !list.isPlaceholderData && page > pages) update({ page: pages });
  }, [d, list.isPlaceholderData, page, pages, update]);
  if (list.error?.status === 403) return <NoPermission what={tt('engWhat.theDocumentRegister')} permission="doc.document.view" />;
  const set = (patch) => {
    setPicked([]);
    update({ ...patch, ...(patch.checkedOut === false ? { checkedOut: '' } : {}), page: 1 });
  };
  const download = async (format) => {
    setExporting(true);
    setError(null);
    try {
      const res = await fetch(documentsUrl(format, scope), { headers: { ...authHeaders(), 'x-correlation-id': globalThis.crypto.randomUUID() } });
      if (!res.ok) throw new Error(tt('documentRegister.exportFailed'));
      const url = URL.createObjectURL(await res.blob());
      Object.assign(document.createElement('a'), { href: url, download: `documents.${format}` }).click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError({ form: err.message });
    } finally {
      setExporting(false);
    }
  };
  const zip = async () => { setError(null); try { const r = await downloadZip(picked); setNotice(tt('engMessage.download', { count: r.included, left: r.left ? tt('engMessage.remaining', { count: r.left }) : '' })); } catch (e) { setError({ form: e.message }); } };
  const folders = tree.data ?? [];
  return (
    <section className="eng-workspace" aria-labelledby="dr-title" data-testid="doc-register">
      <PageHeader id="dr-title" title={tt('documentRegister.documentRegister')} subtitle={tt('documentRegister.everyControlledDocumentWith')} />
      {notice && <p role="status" className="notice" data-testid="dr-notice">{notice}</p>}
      {error?.form && <p role="alert" className="error" data-testid="dr-error">{error.form}</p>}
      <div className="srch-tools">
        {can(session, 'doc.document.create') && <button type="button" className="btn btn-primary" onClick={() => navigateTo(`/documents/new${project ? `?project=${project}` : ''}`)}><Icon name="erp.action.create" size={16} />{' '}{tt('documentRegister.newDocument')}</button>}
        {can(session, 'doc.document.create') && <button type="button" className="btn" onClick={() => setBulk(!bulk)} aria-expanded={bulk}><Truncate text={tt('documentRegister.registerManyFromExcel')} /></button>}
        <button type="button" className="btn" disabled={exporting} onClick={() => download('xlsx')}><Icon name="erp.action.export" size={16} />{' '}{tt('documentRegister.exportXlsx')}</button>
        <button type="button" className="btn" disabled={exporting} onClick={() => download('csv')}><Truncate text={tt('documentRegister.exportCsv')} /></button>
        <button type="button" className="btn" disabled={exporting} onClick={() => download('pdf')}><Truncate text={tt('documentRegister.exportPdf')} /></button>
      </div>
      {bulk && <BulkDialog onClose={() => setBulk(false)} onDone={(o) => setNotice(tt('engMessage.fromSheet', { value: o.created }))} />}
      <div className="doc-register">
        <aside aria-label={tt('documentRegister.projectAndFolders')}>
          <LookupField id="dr-project" label={tt('documentRegister.project')} lookup="iam/projects" value={project} onChange={(v) => set({ projectId: v, folderId: '' })} />
          {project && <button type="button" className="btn btn-small" onClick={() => set({ projectId: '', folderId: '' })}><Truncate text={tt('documentRegister.showAllProjects')} /></button>}
          {project && tree.isPending && <Skeleton label={tt('documentRegister.loadingTheFolders')} rows={2} />}
          {project && folders.length === 0 && !tree.isPending && <p className="muted small" data-testid="no-folders">{tt('documentRegister.thisProjectHasNo')}{manage ? '' : " " + tt('documentRegister.theDocumentControllerCan')}</p>}
          {project && folders.length === 0 && manage && !tree.isPending && <button type="button" className="btn" disabled={template.isPending} onClick={() => { setError(null); template.mutate({ projectId: Number(project), template: 'PROJECT_STANDARD' }, { onSuccess: (r) => setNotice(tt('engMessage.folders', { value: r.folders })), onError: (e) => setError(errorInfo(e)) }); }}><Truncate text={tt('documentRegister.makeTheStandardFolders')} /></button>}
          {folders.length > 0 && <Tree nodes={folders} chosen={folder} onChoose={(id) => set({ folderId: id ?? '' })} />}
          {project && manage && <form className="wf-inline" aria-label={tt('documentRegister.newFolder')} onSubmit={(e) => { e.preventDefault(); setError(null); mkFolder.mutate({ projectId: Number(project), ...(folder ? { parentId: folder } : {}), name: newFolder }, { onSuccess: () => { setNewFolder(''); setNotice(tt('engMessage.folder')); }, onError: (er) => setError(errorInfo(er)) }); }}>
            <Field label={folder ? tt('documentRegister.newFolderInsideThe') : tt('documentRegister.newFolder')} name="name" error={error}><input value={newFolder} maxLength={80} onChange={(e) => setNewFolder(e.target.value)} /></Field><button type="submit" className="btn btn-small" disabled={mkFolder.isPending || !newFolder.trim()}><Truncate text={tt('documentRegister.add')} /></button></form>}
        </aside>
        <div>
          <AuditListFilters><form className="srch-form" role="search" aria-label={tt('documentRegister.filters')} onSubmit={(e) => e.preventDefault()}>
            <label className="field"><span>{tt('documentRegister.type')}</span><select value={filters.docType} onChange={(e) => set({ docType: e.target.value })}><option value="">{tt('documentRegister.anyType')}</option>{(types.data?.types ?? []).map((t) => <option key={t.code} value={t.code}>{t.name}</option>)}</select></label>
            <label className="field"><span>{tt('documentRegister.status')}</span><select value={filters.status} onChange={(e) => set({ status: e.target.value })}><option value="">{tt('documentRegister.anyStatus')}</option>{Object.entries(statusLabels).map(([k, [, l]]) => <option key={k} value={k}>{l}</option>)}</select></label>
            <label className="field"><span>{tt('documentRegister.confidentiality')}</span><select value={filters.confidentiality} onChange={(e) => set({ confidentiality: e.target.value })}><option value="">{tt('documentRegister.any')}</option>{Object.entries(levelsLabels).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
            <label className="field"><span>{tt('documentRegister.validForLessThan')}</span><select value={filters.expiring} onChange={(e) => set({ expiring: e.target.value })}><option value="">{tt('documentRegister.noLimit')}</option><option value="30">{tt('documentRegister.n30Days')}</option><option value="90">{tt('documentRegister.n90Days')}</option><option value="0">{tt('documentRegister.alreadyExpired')}</option></select></label>
            <label className="field"><span>{tt('documentRegister.words')}</span><input type="search" value={filters.q} onChange={(e) => set({ q: e.target.value })} /></label>
            <label className="field"><span><input type="checkbox" checked={filters.checkedOut} onChange={(e) => set({ checkedOut: e.target.checked })} />{' '}{tt('documentRegister.checkedOut')}</span></label>
            <label className="field"><span>{tt('documentRegister.order')}</span><select value={filters.sort} onChange={(e) => set({ sort: e.target.value })}><option value="newest">{tt('documentRegister.newestFirst')}</option><option value="number">{tt('documentRegister.number')}</option><option value="title">{tt('documentRegister.title')}</option><option value="expiry">{tt('documentRegister.expiry')}</option><option value="updated">{tt('documentRegister.lastChanged')}</option></select></label>
            {JSON.stringify(filters) !== JSON.stringify(EMPTY) && <button type="button" className="btn" onClick={() => set(EMPTY)}><Truncate text={tt('documentRegister.clearFilters')} /></button>}
          </form></AuditListFilters>
          {picked.length > 0 && <div className="srch-tools" role="group" aria-label={tt('documentRegister.forTheChosenDocuments')}><span>{tt('documentRegister.chosen', { pickedCount: picked.length ?? '' })}</span><button type="button" className="btn" onClick={zip}><Truncate text={tt('documentRegister.downloadAsAZip')} /></button><button type="button" className="btn" onClick={() => setPicked([])}><Truncate text={tt('documentRegister.clearTheChoice')} /></button></div>}
          {(list.isPending || list.isPlaceholderData) && <Skeleton label={tt('documentRegister.loadingTheRegister')} rows={4} />}
          {list.isError && list.error?.status !== 403 && <ErrorState title={tt('documentRegister.theRegisterCouldNot')} error={list.error} onRetry={() => list.refetch()} />}
          {d && (d.rows.length === 0 ? <EmptyState title={tt('documentRegister.noDocumentHere')} message={tt('engMessage.documentsAppearHereWhenTheyAre')} action={can(session, 'doc.document.create') ? { label: tt('documentRegister.newDocument'), onClick: () => navigateTo('/documents/new') } : undefined} /> : (
            <div className="table-wrap" tabIndex={0} role="region" aria-label={tt('documentRegister.documents')}>
              <table className="grid">
                <thead><tr><th><span className="sr-only">{tt('documentRegister.choose')}</span></th><th>{tt('documentRegister.number')}</th><th>{tt('documentRegister.title')}</th><th>{tt('documentRegister.type')}</th><th>{tt('documentRegister.rev')}</th><th>{tt('documentRegister.status')}</th><th>{tt('documentRegister.confidentiality')}</th><th>{tt('documentRegister.validUntil')}</th><th>{tt('documentRegister.holder')}</th></tr></thead>
                <tbody>{d.rows.map((r) => (
                  <tr key={r.id} data-testid={`doc-${r.id}`}>
                    <td data-label={tt('documentRegister.choose')}><input type="checkbox" aria-label={tt('engDetail.choose', { a: r.docNo })} checked={picked.includes(r.id)} onChange={() => setPicked(picked.includes(r.id) ? picked.filter((x) => x !== r.id) : [...picked, r.id])} /></td>
                    <th scope="row" data-label={tt('documentRegister.number')}><Link to={docLink(r.id)}>{r.docNo}</Link></th>
                    <td data-label={tt('documentRegister.title')}><Truncate text={r.title} /><br /><span className="muted small">{r.discipline ?? ''}</span></td><td data-label={tt('documentRegister.type')}>{r.typeName}</td><td data-label={tt('documentRegister.rev')}>{r.revision ?? '—'}</td>
                    <td data-label={tt('documentRegister.status')}><StatusBadge status={statusLabels[r.status][0]} label={statusLabels[r.status][1]} /></td><td data-label={tt('documentRegister.confidentiality')}>{levelsLabels[r.confidentiality]}</td>
                    <td data-label={tt('documentRegister.validUntil')}>{r.validUntil ? formatDate(r.validUntil) : ''}{r.daysToExpiry !== null && r.daysToExpiry < 0 ? <span className="error small">{' '}{tt('documentRegister.expired')}</span> : r.daysToExpiry !== null && r.daysToExpiry <= 30 ? <span className="small"> {r.daysToExpiry}{' '}{tt('documentRegister.dayS')}</span> : ''}</td>
                    <td data-label={tt('documentRegister.holder')}>{r.checkedOutBy ? <StatusBadge status="returned" label={tt('engDetail.checked', { a: r.checkedOutBy })} /> : ''}</td>
                  </tr>))}</tbody>
              </table>
            </div>))}
          <div className="pager"><span>{d?.total ?? 0}{' '}{tt('documentRegister.documentSPageOf', { page: page ?? '' })}{' '}{pages}</span>
            <button type="button" className="btn" disabled={page <= 1} onClick={() => setPage(page - 1)}><Truncate text={tt('documentRegister.previous')} /></button><button type="button" className="btn" disabled={page >= pages} onClick={() => setPage(page + 1)}><Truncate text={tt('documentRegister.next')} /></button></div>
        </div>
      </div>
    </section>
  );
}
