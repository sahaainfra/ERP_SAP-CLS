import { useEffect, useRef, useState } from 'react';
import { Field } from '../core/pages/ui.jsx';
import { writeParam } from '../hr/hrAddress.js';
import { useT } from '../../platform/i18n/index.js';
import { AttachmentList, FileUploader } from '../core/components/Attachments.jsx';
import { fetchFileUrl, useFiles } from '../core/api/index.js';

/** The query of the address, followed when the page moves to another record of the same route. */
export function useSearch() {
  const [search, setSearch] = useState(window.location.search);
  useEffect(() => { const on = () => setSearch(window.location.search); window.addEventListener('popstate', on); return () => window.removeEventListener('popstate', on); }, []);
  return new URLSearchParams(search);
}
/** P291-P300: one parameter of a report or form kept in the address (`key=`): read on load and on Back, written without a new history entry ('' or `fallback` removes it). `kind` 'id' reads a number or null,
 * 'flag' reads '1' as true (written only when it differs from `fallback`), 'text' the text. */
export function useParam(key, kind = 'id', fallback = kind === 'flag' ? false : kind === 'id' ? null : '') {
  const read = () => { const v = new URLSearchParams(window.location.search).get(key); if (v == null) return fallback; return kind === 'id' ? (Number(v) || null) : kind === 'flag' ? v === '1' : v; };
  const [value, setValue] = useState(read);
  useEffect(() => { const on = () => setValue(read()); window.addEventListener('popstate', on); return () => window.removeEventListener('popstate', on); }, []);
  const set = (v) => { setValue(v); writeParam(key, kind === 'flag' ? (v === fallback ? '' : v ? '1' : '0') : v == null ? '' : String(v)); };
  return [value, set];
}
/** The tabs of the estimate: a tab list a keyboard walks with the arrow keys. */
export function Tabs({ tabs, active, onChange, label }) {
  const t = useT('est');
  const move = (e, i) => { if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { const n = (i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length; onChange(tabs[n]); document.getElementById(`etab-${tabs[n]}`)?.focus(); } };
  return (
    <div role="tablist" aria-label={label} className="tabs no-print" data-testid="tabs">
      {tabs.map((k, i) => <button key={k} id={`etab-${k}`} type="button" role="tab" aria-selected={active === k} tabIndex={active === k ? 0 : -1} className={`btn${active === k ? ' btn-primary' : ''}`} onClick={() => onChange(k)} onKeyDown={(e) => move(e, i)} data-testid={`tab-${k}`}>{t(`tab.${k}`)}</button>)}
    </div>
  );
}
/** An estimate chosen from the list (for the reports and the import). */
export function EstimatePicker({ id, value, onChange, rows, label }) {
  return <label htmlFor={id}>{label} <select id={id} value={value ?? ''} onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)} data-testid={id}><option value="">–</option>{rows.map((r) => <option key={r.id} value={r.id}>{r.ref} · {r.title} ({r.statusLabel})</option>)}</select></label>;
}

/** The drawing beside the sheet (FR-01): the files attached to the record, the chosen one shown (an image or a PDF), the others a click away. */
export function DrawingViewer({ entity, entityId, canEdit }) {
  const t = useT('est');
  const files = useFiles({ entity, entityId });
  const [pick, setPick] = useState(null); const [url, setUrl] = useState(null);
  const list = (files.data ?? []).filter((f) => f.current !== false);
  const shown = list.find((f) => f.id === pick) ?? list.find((f) => f.scanStatus === 'CLEAN');
  useEffect(() => { let live = true; setUrl(null); if (shown?.scanStatus === 'CLEAN') fetchFileUrl(shown.id).then((l) => live && setUrl(l.url)).catch(() => {}); return () => { live = false; }; }, [shown?.id, shown?.scanStatus]);
  const ext = String(shown?.extension ?? '').toLowerCase();
  return (
    <aside className="mdm-panel" aria-label={t('to.drawing')} data-testid="drawing-viewer">
      <h2>{t('to.drawing')}</h2>
      {list.length > 1 && <select value={shown?.id ?? ''} onChange={(e) => setPick(Number(e.target.value))} aria-label={t('to.drawingPick')}>{list.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</select>}
      {!shown ? <p className="muted">{t('to.noDrawing')}</p> : !url ? <p className="muted">{shown.scanStatus === 'CLEAN' ? '…' : t('to.scanning')}</p>
        : ['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(ext) ? <img src={url} alt={shown.name} style={{ maxWidth: '100%' }} data-testid="drawing-image" />
          : ext === 'pdf' ? <iframe src={url} title={shown.name} style={{ width: '100%', minHeight: 420, border: 0 }} />
            : <a href={url} target="_blank" rel="noreferrer">{shown.name}</a>}
      {canEdit && <FileUploader entity={entity} entityId={entityId} />}
      <AttachmentList entity={entity} entityId={entityId} canEdit={canEdit} />
    </aside>
  );
}

// P295, P297: a new revision asked on the page instead of two browser prompts: the drawing revision (up to 20 characters, may stay empty) and, for a released sheet, why (at least 5 characters).
// What the server refuses is said in the panel and what was typed stays; it closes only when `onSend` resolves true.
/** @param {{ title: string, needsReason: boolean, busy: boolean, error?: string | null, onSend: (b: { drawingRev: string | null, reason?: string }) => Promise<boolean>, onClose: () => void, testid: string }} props */
export function RevisePanel({ title, needsReason, busy, error, onSend, onClose, testid }) {
  const t = useT('est');
  const [rev, setRev] = useState(''); const [why, setWhy] = useState(''); const [mine, setMine] = useState(null);
  const ref = useRef(null);
  useEffect(() => { ref.current?.focus(); }, []);
  const said = mine ?? (error ? { form: error } : null);
  const send = async (e) => {
    e.preventDefault();
    if (busy) return;
    const f = {};
    if (rev.trim().length > 20) f.drawingRev = t('check.rev20');
    if (needsReason && why.trim().length < 5) f.reason = t('act.why');
    if (Object.keys(f).length) { setMine({ form: Object.values(f)[0], fields: f }); document.getElementById(f.drawingRev ? `${testid}-rev` : `${testid}-why`)?.focus(); return; }
    setMine(null);
    if (await onSend({ drawingRev: rev.trim() || null, ...(needsReason ? { reason: why.trim() } : {}) })) onClose();
  };
  return (
    <form className="mdm-panel" noValidate aria-label={title} onSubmit={send} data-testid={`${testid}-form`}>
      <h3>{title}</h3>
      {said && <p className="field-error" role="alert" data-testid={`${testid}-error`}>{said.form}</p>}
      <Field label={t('to.newDrawingRev')} name="drawingRev" error={said?.fields?.drawingRev ? said : null}><input id={`${testid}-rev`} ref={ref} maxLength={40} value={rev} onChange={(e) => setRev(e.target.value)} data-testid={`${testid}-rev`} /></Field>
      {needsReason && <Field label={t('act.reason')} name="reason" error={said?.fields?.reason ? said : null}><textarea id={`${testid}-why`} rows={2} maxLength={500} value={why} onChange={(e) => setWhy(e.target.value)} data-testid={`${testid}-why`} /></Field>}
      <div className="actions">
        <button type="button" className="btn" onClick={onClose} data-testid={`${testid}-close`}>{t('act.close')}</button>
        <button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy} data-testid={`${testid}-go`}>{busy ? t('cls.working') : t('to.revise')}</button>
      </div>
    </form>
  );
}

/** The label of a field of a line of a sheet (`lines.3.length` -> "Line 4 (B.1), Length"); `labels` maps the field to its text key. */
export function lineLabel(t, key, lines, labels, refOf) {
  const m = /^lines\.(\d+)\.(\w+)$/.exec(key); if (!m) return null;
  const i = Number(m[1]); const ref = refOf(lines[i] ?? {});
  return { i, field: m[2], label: t('to.rowField', { row: i + 1, ref: ref ? ` (${ref})` : '', field: labels[m[2]] ? t(labels[m[2]]) : m[2] }) };
}
