import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import { Field, Link, errorInfo } from '../core/pages/ui.jsx';
import { Region } from '../site/records-parts.jsx';
import { fmtDate, pl } from './api.js';
import './plant-cls.css';

// Pieces the plant pages share (part 17.01): the runner of a call, the project and site filter, a record table and the export button.
// P486: the filters are labelled fields (stacked on a phone, 44 px); the records name their row by the machine; the export works one at a time and says on the page that the file is ready or why it
// failed (never a browser alert).
export function useRunner() {
  const qc = useQueryClient(); const [error, setError] = useState(null); const [note, setNote] = useState(null); const [busy, setBusy] = useState(false);
  const run = async (fn, done) => { setError(null); setNote(null); setBusy(true); try { const x = await fn(); if (done) setNote(done); qc.invalidateQueries({ queryKey: ['plant'] }); qc.invalidateQueries({ queryKey: ['list'] }); return x; } catch (e) { setError(errorInfo(e)); return null; } finally { setBusy(false); } };
  return { error, setError, note, setNote, busy, run };
}
export function FilterPanel({ value, onChange, testId = 'pd-filters' }) {
  const t = useT('plant'); const oq = useQuery({ queryKey: ['plant', 'options'], queryFn: pl.options, retry: false }); const o = oq.data; const set = (k, v) => onChange({ ...value, [k]: v, ...(k === 'projectId' ? { siteId: '' } : {}) });
  const sites = (o?.sites ?? []).filter((s) => !value.projectId || String(s.projectId) === String(value.projectId));
  return (
    <form className="mdm-panel no-print pr-form" onSubmit={(e) => e.preventDefault()} aria-label={t('filters')} data-testid={testId}><div className="form-grid">
      <Field label={t('project')} name="projectId" error={null}><select id={`${testId}-project-i`} value={value.projectId ?? ''} onChange={(ev) => set('projectId', ev.target.value)} data-testid="pd-project"><option value="">{t('allProjects')}</option>{(o?.projects ?? []).map((p) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}</select></Field>
      <Field label={t('site')} name="siteId" error={null}><select id={`${testId}-site-i`} value={value.siteId ?? ''} onChange={(ev) => set('siteId', ev.target.value)} data-testid="pd-site"><option value="">{t('allSites')}</option>{sites.map((s) => <option key={s.id} value={s.id}>{s.code} · {s.name}</option>)}</select></Field></div>
      {(value.projectId || value.siteId) && <div className="pr-actions pr-big"><button type="button" className="btn" onClick={() => onChange({ ...value, projectId: '', siteId: '' })} data-testid={`${testId}-clear`}>{t('clearFilters')}</button></div>}</form>
  );
}
export function RecordTable({ rows, testId = 'pd-drill-table', caption }) {
  const t = useT('plant'); if (!rows?.length) return <p className="muted" data-testid={`${testId}-empty`}>{t('noRecords')}</p>;
  return (
    <Region label={caption ?? t('records')} testid={`${testId}-region`}><table className="data-table" data-testid={testId}>{caption && <caption>{caption}</caption>}<thead><tr><th scope="col">{t('assetCode')}</th><th scope="col">{t('detail')}</th><th scope="col">{t('project')}</th><th scope="col">{t('where')}</th><th scope="col">{t('date')}</th><th scope="col" className="num">{t('daysLeft')}</th><th scope="col">{t('note')}</th></tr></thead>
      <tbody>{rows.map((r, i) => <tr key={`${r.id}-${i}`} data-testid={`${testId}-row`}><th scope="row" data-label={t('assetCode')}><Link to={r.link}>{r.docNo}</Link></th><td data-label={t('detail')}>{r.label}</td><td data-label={t('project')}>{r.project}{r.site ? `/${r.site}` : ''}</td><td data-label={t('where')}>{r.status}</td><td data-label={t('date')}>{r.date ? fmtDate(r.date.slice(0, 10)) : ''}</td><td className="num" data-label={t('daysLeft')}>{r.ageDays ?? ''}</td><td data-label={t('note')}>{r.note ?? ''}</td></tr>)}</tbody></table></Region>
  );
}
/** CSV of what is on screen: the server applies the same filters and scope. One at a time; the file being ready, or why it failed, is said next to the button. */
export function ExportButton({ query, name, label, path, testId = 'pd-export' }) {
  const t = useT('plant'); const [busy, setBusy] = useState(false); const [said, setSaid] = useState(null);
  const go = async () => { if (busy) return; setBusy(true); setSaid(null); try { await pl.exportFile(query, name, path); setSaid({ ok: true, text: t('cls.fileReady') }); } catch { setSaid({ ok: false, text: t('exportFailed') }); } finally { setBusy(false); } };
  return (
    <span className="pl-file">
      <button type="button" className="btn" disabled={busy} aria-busy={busy} data-testid={testId} onClick={go}>{busy ? t('cls.working') : label ?? t('export')}</button>
      {said && <span className={said.ok ? 'muted small' : 'field-error small'} role={said.ok ? 'status' : 'alert'} data-testid={`${testId}-said`}>{said.text}</span>}
    </span>
  );
}
