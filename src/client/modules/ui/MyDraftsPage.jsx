import { useEffect, useRef, useState } from 'react';
import { fetchAllDrafts, useDiscardDrafts, useMyDrafts } from './api.js';
import { downloadCsv, navigateTo, Pager, QueryState, useOneAtATime, usePageTitle } from '../core/pages/ui.jsx';
import Icon from '../../platform/design/Icon.jsx';
import { formatDateTime, toCsv } from '../../platform/format.js';
import { formPageFor } from '../../platform/forms/index.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';

const SAVED_BY = { autosave: 'Kept automatically', blur: 'Kept on leaving a field', manual: 'Saved by you' };

/**
 * My Drafts (part 03.02, FR-07): every form a person left unfinished, on any device, newest first. Resume opens the form with the draft
 * waiting; discard removes drafts (one or many). Only the person's own drafts are ever listed.
 */
export default function MyDraftsPage({ session }) {
  const scope = JSON.stringify([session.companyId, session.user]);
  return <DraftList key={scope} scope={scope} canStart={session.permissions.includes('core.sample.use')} />;
}

function DraftList({ scope, canStart }) {
  const t = useT('uix');
  usePageTitle(t('myDrafts.myDrafts2'));
  const saved = window.history.state?.draftList;
  const view = saved?.scope === scope ? saved : {};
  const [page, setPage] = useState(view.page ?? 1);
  const [pageSize, setPageSize] = useState(view.pageSize ?? 25);
  const [q, setQ] = useState(view.q ?? '');
  const [formCode, setFormCode] = useState(view.formCode ?? '');
  const [sort, setSort] = useState(view.sort ?? '-savedAt');
  const [selected, setSelected] = useState(() => new Set());
  const [notice, setNotice] = useState('');
  const sheet = useRef(null);
  const exportRequest = useRef(null);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');
  const once = useOneAtATime();
  useEffect(() => () => exportRequest.current?.abort(), []);
  useEffect(() => {
    window.history.replaceState({ ...window.history.state, draftList: { scope, page, pageSize, q, formCode, sort } }, '');
  }, [scope, page, pageSize, q, formCode, sort]);
  const list = useMyDrafts({ scope, page, pageSize, q, sort, formCode });
  const discard = useDiscardDrafts();
  const lastPage = list.isSuccess ? list.data.meta.totalPages : null;
  useEffect(() => { if (lastPage && page > lastPage) setPage(lastPage); }, [page, lastPage]);
  const rows = list.isSuccess ? list.data.data : [];
  const forms = list.data?.forms ?? [];
  const allChosen = rows.length > 0 && rows.every((r) => selected.has(r.id));
  const togglePage = () => setSelected(allChosen ? new Set() : new Set(rows.map((r) => r.id)));
  const toggle = (id) => setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const remove = once(async (ids) => {
    if (!window.confirm(`Discard ${ids.length === 1 ? 'this draft' : `${ids.length} drafts`}? This cannot be undone.`)) return;
    setError('');
    setNotice('');
    try {
      const r = await discard.mutateAsync(ids);
      setSelected(new Set());
      setNotice(`${r.discarded} draft(s) discarded.${r.notFound ? ` ${r.notFound} had already gone (saved or discarded elsewhere).` : ''}`);
    } catch (err) {
      setError(`${err.message}${err.correlationId ? ` (Correlation ID ${err.correlationId})` : ''}`);
    }
  });
  const exportCsv = async () => {
    if (exportRequest.current) return;
    const controller = new AbortController();
    exportRequest.current = controller;
    setExporting(true);
    setError('');
    try {
      const all = await fetchAllDrafts({ q, formCode, sort, signal: controller.signal });
      if (controller.signal.aborted) return;
      const csv = toCsv(['Form', 'Title', 'Record', 'Saved at', 'How', 'Size (KB)'], all.map((d) => [d.formName, d.title, d.entityKey || 'new', formatDateTime(d.savedAt), SAVED_BY[d.savedBy], Math.ceil(d.bytes / 1024)]));
      downloadCsv('my-drafts.csv', csv, undefined, all.length, { q, formCode, sort });
    } catch (err) {
      if (!controller.signal.aborted) setError(err.message);
    } finally {
      exportRequest.current = null;
      if (!controller.signal.aborted) setExporting(false);
    }
  };
  const filters = (
    <>
      <label className="shell-field">
        <span>{t('myDrafts.form')}</span>
        <select value={formCode} onChange={(e) => { setFormCode(e.target.value); setPage(1); setSelected(new Set()); }}>
          <option value="">{t('myDrafts.formAny')}</option>
          {forms.map((f) => <option key={f.code} value={f.code}>{f.name}</option>)}
        </select>
      </label>
      <label className="shell-field">
        <span>{t('myDrafts.sort')}</span>
        <select value={sort} onChange={(e) => setSort(e.target.value)}>
          <option value="-savedAt">{t('myDrafts.mostRecentFirst')}</option><option value="savedAt">{t('myDrafts.oldestFirst')}</option><option value="title">{t('myDrafts.title')}</option><option value="formCode">{t('myDrafts.form')}</option>
        </select>
      </label>
      <label className="shell-field">
        <span>{t('myDrafts.rowsPerPage')}</span>
        <select value={pageSize} onChange={(e) => { setPageSize(Number(e.target.value)); setPage(1); }}>
          {[25, 50, 100].map((n) => <option key={n} value={n}>{t('myDrafts.perPage', { n: n ?? '' })}</option>)}
        </select>
      </label>
    </>
  );
  return (
    <section className="my-drafts" aria-labelledby="page-title">
      <nav aria-label={t('myDrafts.breadcrumb')} className="breadcrumb">{t('myDrafts.myAccountMyDrafts')}</nav>
      <PageHeader id="page-title" title={t('myDrafts.myDrafts2')} subtitle={t('myDrafts.formsYouStartedAnd')} />
      <p role="status" className="notice" data-testid="drafts-notice">{notice}</p>
      <div className="toolbar">
        <input type="search" aria-label={t('myDrafts.searchDrafts')} placeholder={t('myDrafts.searchTitleOrForm')} value={q} onChange={(e) => { setQ(e.target.value); setPage(1); setSelected(new Set()); }} />
        <div className="drafts-inline-filters">{filters}</div>
        <button className="btn drafts-filter-trigger" type="button" aria-haspopup="dialog" onClick={() => sheet.current?.showModal()}>{t('myDrafts.filters')}</button>
        <dialog className="dialog drafts-filter-sheet" ref={sheet} aria-label={t('myDrafts.filters')}>
          <h2>{t('myDrafts.filters')}</h2>
          {filters}
          <button type="button" className="btn" onClick={() => sheet.current.close()}>{t('myDrafts.done')}</button>
        </dialog>
        <button type="button" className="btn" onClick={exportCsv} aria-busy={exporting} disabled={!rows.length || exporting}><Icon name="erp.action.export" size={16} />{exporting ? t('myDrafts.exporting') : t('myDrafts.exportCsv')}</button>
        {selected.size > 0 && <button type="button" className="btn" onClick={() => remove([...selected])} disabled={discard.isPending}><Icon name="erp.action.delete" size={16} />{t('myDrafts.discardSelected', { size: selected.size ?? '' })}</button>}
      </div>
      {error && <p role="alert" className="field-error">{error}</p>}
      <QueryState query={list} what="your drafts" permission="a signed-in account" />
      {list.isSuccess && page <= lastPage && rows.length === 0 && (
        <div className="state">
          <h2>{q || formCode ? t('myDrafts.noDraftsMatch') : t('myDrafts.noDrafts')}</h2>
          <p>{q || formCode ? t('myDrafts.changeTheSearchOr') : t('myDrafts.whenYouStartA')}</p>
          {canStart && !q && !formCode && <button type="button" className="btn btn-primary" onClick={() => navigateTo('/admin/sample-requests?new=1')}>{t('myDrafts.startASampleMaterial')}</button>}
        </div>
      )}
      {rows.length > 0 && (
        <>
          <label className="drafts-select-page"><input type="checkbox" checked={allChosen} onChange={togglePage} />{t('myDrafts.selectEveryDraftOn')}</label>
          <div className="table-wrap">
            <table>
              <caption className="visually-hidden">{t('myDrafts.myDrafts')}</caption>
              <thead>
                <tr>
                  <th scope="col"><label className="draft-check"><input type="checkbox" aria-label={t('myDrafts.selectEveryDraftOn')} checked={allChosen} onChange={togglePage} /></label></th>
                  <th scope="col">{t('myDrafts.form')}</th><th scope="col">{t('myDrafts.title')}</th><th scope="col">{t('myDrafts.record')}</th><th scope="col">{t('myDrafts.saved')}</th><th scope="col"><span className="visually-hidden">{t('myDrafts.actions')}</span></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((d) => {
                  const to = formPageFor(d.formCode, d.entityKey);
                  return (
                    <tr key={d.id} data-testid={`draft-${d.id}`}>
                      <td data-label="Select"><label className="draft-check"><input type="checkbox" aria-label={`Select the draft ${d.title || d.formName}`} checked={selected.has(d.id)} onChange={() => toggle(d.id)} /></label></td>
                      <td data-label="Form">{d.formName}</td>
                      <td data-label="Title">{d.title || <span className="muted">{t('myDrafts.untitled')}</span>}</td>
                      <td data-label="Record">{d.entityKey ? `Changes to #${d.entityKey}` : t('myDrafts.new')}</td>
                      <td data-label="Saved">{formatDateTime(d.savedAt)}<br /><span className="muted small">{SAVED_BY[d.savedBy]}</span></td>
                      <td data-label="Actions">
                        <span className="actions">
                          {to ? <button type="button" className="btn btn-small btn-primary" onClick={() => navigateTo(to)}>{t('myDrafts.resume')}</button> : <span className="muted small">{t('myDrafts.formNotAvailableHere')}</span>}
                          <button type="button" className="btn btn-small" disabled={discard.isPending} onClick={() => remove([d.id])} aria-label={`Discard the draft ${d.title || d.formName}`}>{t('myDrafts.discard')}</button>
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Pager meta={list.data.meta} page={page} setPage={setPage} noun="drafts" />
        </>
      )}
    </section>
  );
}
