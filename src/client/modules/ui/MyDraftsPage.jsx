import { useState } from 'react';
import { fetchAllDrafts, useDiscardDrafts, useMyDrafts } from './api.js';
import { downloadCsv, navigateTo, Pager, QueryState, usePageTitle } from '../core/pages/ui.jsx';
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
export default function MyDraftsPage() {
  const t = useT('uix');
  usePageTitle(t('myDrafts.myDrafts2'));
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [q, setQ] = useState('');
  const [formCode, setFormCode] = useState('');
  const [sort, setSort] = useState('-savedAt');
  const [selected, setSelected] = useState(() => new Set());
  const [notice, setNotice] = useState('');
  const list = useMyDrafts({ page, pageSize, q, sort, formCode });
  const discard = useDiscardDrafts();
  const rows = list.data?.data ?? [];
  const forms = list.data?.forms ?? [];
  const allChosen = rows.length > 0 && rows.every((r) => selected.has(r.id));
  const toggle = (id) => setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const remove = async (ids) => {
    if (!window.confirm(`Discard ${ids.length === 1 ? 'this draft' : `${ids.length} drafts`}? This cannot be undone.`)) return;
    try {
      const r = await discard.mutateAsync(ids);
      setSelected(new Set());
      setNotice(`${r.discarded} draft(s) discarded.${r.notFound ? ` ${r.notFound} had already gone (saved or discarded elsewhere).` : ''}`);
    } catch (err) {
      setNotice(`${err.message}${err.correlationId ? ` (Correlation ID ${err.correlationId})` : ''}`);
    }
  };
  const exportCsv = async () => {
    const all = await fetchAllDrafts({ q, formCode });
    downloadCsv('my-drafts.csv', toCsv(['Form', 'Title', 'Record', 'Saved at', 'How', 'Size (KB)'], all.map((d) => [d.formName, d.title, d.entityKey || 'new', formatDateTime(d.savedAt), SAVED_BY[d.savedBy], Math.ceil(d.bytes / 1024)])));
  };
  return (
    <section aria-labelledby="page-title">
      <nav aria-label={t('myDrafts.breadcrumb')} className="breadcrumb">{t('myDrafts.myAccountMyDrafts')}</nav>
      <PageHeader id="page-title" title={t('myDrafts.myDrafts2')} subtitle={t('myDrafts.formsYouStartedAnd')} />
      <p role="status" className="notice" data-testid="drafts-notice">{notice}</p>
      <div className="toolbar">
        <input type="search" aria-label={t('myDrafts.searchDrafts')} placeholder={t('myDrafts.searchTitleOrForm')} value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
        <select aria-label={t('myDrafts.form')} value={formCode} onChange={(e) => { setFormCode(e.target.value); setPage(1); }}>
          <option value="">{t('myDrafts.formAny')}</option>
          {forms.map((f) => <option key={f.code} value={f.code}>{f.name}</option>)}
        </select>
        <select aria-label={t('myDrafts.sort')} value={sort} onChange={(e) => setSort(e.target.value)}>
          <option value="-savedAt">{t('myDrafts.mostRecentFirst')}</option><option value="savedAt">{t('myDrafts.oldestFirst')}</option><option value="title">{t('myDrafts.title')}</option><option value="formCode">{t('myDrafts.form')}</option>
        </select>
        <select aria-label={t('myDrafts.rowsPerPage')} value={pageSize} onChange={(e) => { setPageSize(Number(e.target.value)); setPage(1); }}>
          {[25, 50, 100].map((n) => <option key={n} value={n}>{t('myDrafts.perPage', { n: n ?? '' })}</option>)}
        </select>
        <button type="button" className="btn" onClick={exportCsv} disabled={!rows.length}><Icon name="erp.action.export" size={16} />{t('myDrafts.exportCsv')}</button>
        {selected.size > 0 && <button type="button" className="btn" onClick={() => remove([...selected])} disabled={discard.isPending}><Icon name="erp.action.delete" size={16} />{t('myDrafts.discardSelected', { size: selected.size ?? '' })}</button>}
      </div>
      <QueryState query={list} what="your drafts" permission="a signed-in account" />
      {list.data && rows.length === 0 && (
        <div className="state">
          <h2>{q || formCode ? t('myDrafts.noDraftsMatch') : t('myDrafts.noDrafts')}</h2>
          <p>{q || formCode ? t('myDrafts.changeTheSearchOr') : t('myDrafts.whenYouStartA')}</p>
          {!q && !formCode && <button type="button" className="btn btn-primary" onClick={() => navigateTo('/admin/sample-requests?new=1')}>{t('myDrafts.startASampleMaterial')}</button>}
        </div>
      )}
      {rows.length > 0 && (
        <>
          <div className="table-wrap">
            <table>
              <caption className="visually-hidden">{t('myDrafts.myDrafts')}</caption>
              <thead>
                <tr>
                  <th scope="col"><input type="checkbox" aria-label={t('myDrafts.selectEveryDraftOn')} checked={allChosen} onChange={() => setSelected(allChosen ? new Set() : new Set(rows.map((r) => r.id)))} /></th>
                  <th scope="col">{t('myDrafts.form')}</th><th scope="col">{t('myDrafts.title')}</th><th scope="col">{t('myDrafts.record')}</th><th scope="col">{t('myDrafts.saved')}</th><th scope="col"><span className="visually-hidden">{t('myDrafts.actions')}</span></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((d) => {
                  const to = formPageFor(d.formCode, d.entityKey);
                  return (
                    <tr key={d.id} data-testid={`draft-${d.id}`}>
                      <td data-label="Select"><input type="checkbox" aria-label={`Select the draft ${d.title || d.formName}`} checked={selected.has(d.id)} onChange={() => toggle(d.id)} /></td>
                      <td data-label="Form">{d.formName}</td>
                      <td data-label="Title">{d.title || <span className="muted">{t('myDrafts.untitled')}</span>}</td>
                      <td data-label="Record">{d.entityKey ? `Changes to #${d.entityKey}` : t('myDrafts.new')}</td>
                      <td data-label="Saved">{formatDateTime(d.savedAt)}<br /><span className="muted small">{SAVED_BY[d.savedBy]}</span></td>
                      <td data-label="Actions">
                        <span className="actions">
                          {to ? <button type="button" className="btn btn-small btn-primary" onClick={() => navigateTo(to)}>{t('myDrafts.resume')}</button> : <span className="muted small">{t('myDrafts.formNotAvailableHere')}</span>}
                          <button type="button" className="btn btn-small" onClick={() => remove([d.id])} aria-label={`Discard the draft ${d.title || d.formName}`}>{t('myDrafts.discard')}</button>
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
