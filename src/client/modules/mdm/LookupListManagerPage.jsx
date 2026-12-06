import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { ErrorSummary } from '../../platform/forms/index.js';
import { formatDateTime } from '../../platform/format.js';
import { Field, Link, errorInfo, usePageTitle } from '../core/pages/ui.jsx';
import { keyMaker, mdm } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';
import './LookupListManagerPage.css';

// Lookup List Manager (Administration, part 06.02, FR-08): choose a list (priorities, document categories, disciplines, trades, skills, defect categories, delay causes, weather types, incident types and
// any list added under Lookup Lists), edit its values with their Hindi labels and order in a grid, add a value, switch one off. Saving sends the whole list with a reason: new values are added, changed ones
// updated, removed ones made inactive (never deleted, so old records keep their code). The system administrator keeps the lists; a value shows in Hindi to people who work in Hindi.
// P158: the list, the search and the shown values are in the address; totals (values, active, switched off, unsaved changes) with the filters said; the grid is checked on the page with an error summary that
// links to each cell; switching list with unsaved edits asks first; the save carries the versions read (someone else's change is a conflict, the edits stay) and one key per body (a retry after a lost answer
// saves once); a failed reload keeps the grid.
const blank = () => ({ code: '', labelEn: '', labelHi: '', sortOrder: null, active: true, isNew: true });
const CODE = /^[A-Z0-9][A-Z0-9_]{0,29}$/;
const SHOWS = ['all', 'active', 'inactive'];
const fromUrl = () => { const s = new URLSearchParams(window.location.search); const show = s.get('show'); return { list: s.get('list') ?? '', q: s.get('q') ?? '', show: SHOWS.includes(show) ? show : 'all' }; };
const toUrl = (f) => {
  const s = new URLSearchParams(window.location.search);
  for (const k of ['list', 'q', 'show']) s.delete(k);
  if (f.list) s.set('list', f.list);
  if (f.q) s.set('q', f.q);
  if (f.show !== 'all') s.set('show', f.show);
  const next = `${window.location.pathname}${s.toString() ? `?${s}` : ''}`;
  if (next !== `${window.location.pathname}${window.location.search}`) window.history.replaceState(window.history.state, '', next);
};
const fromServer = (rows) => rows.map((r) => ({ code: r.code, labelEn: r.labelEn, labelHi: r.labelHi ?? '', sortOrder: r.sortOrder, active: r.active, isNew: false }));
const same = (a, b) => JSON.stringify(a.map(({ code, labelEn, labelHi, active }) => [code, labelEn, labelHi, active])) === JSON.stringify(b.map(({ code, labelEn, labelHi, active }) => [code, labelEn, labelHi, active]));

/** What is wrong with the grid before it is sent: a code (new values), an English label, no code twice, a reason. Paths are `values.<row>.<field>` and `reason`. */
export function checkList(rows, reason, t) {
  const fields = {};
  const seen = new Map();
  rows.forEach((r, i) => {
    const code = r.code.trim().toUpperCase();
    if (r.isNew && !code && !r.labelEn.trim()) return; // an empty new row is left out
    if (r.isNew && !code) fields[`values.${i}.code`] = t('lookupListManager.errCode');
    else if (r.isNew && !CODE.test(code)) fields[`values.${i}.code`] = t('lookupListManager.errCodeFormat');
    else if (seen.has(code)) fields[`values.${i}.code`] = t('lookupListManager.errTwice', { code, row: seen.get(code) + 1 });
    if (code && !seen.has(code)) seen.set(code, i);
    if (!r.labelEn.trim()) fields[`values.${i}.labelEn`] = t('lookupListManager.errLabel');
  });
  if (reason.trim().length < 5) fields.reason = t('lookupListManager.errReason');
  return fields;
}

export default function LookupListManagerPage() {
  const t = useT('mdm');
  usePageTitle(t('lookupListManager.lookupListManager'));
  const qc = useQueryClient();
  const lists = useQuery({ queryKey: ['mdm', 'lists'], queryFn: mdm.lists, retry: false });
  const [f, setF] = useState(fromUrl);
  const code = f.list;
  const values = useQuery({ queryKey: ['mdm', 'list', code], queryFn: () => mdm.listValues(code, { all: 'true', lang: 'en' }), enabled: Boolean(code), retry: false });
  const [rows, setRows] = useState([]);
  const [base, setBase] = useState({ list: '', rows: [], seen: {} });
  const [reason, setReason] = useState('');
  const [error, setError] = useState(null);
  const [note, setNote] = useState(null);
  const [busy, setBusy] = useState(false);
  const [asked, setAsked] = useState(null);
  const keyOf = useRef(keyMaker()).current;
  const dirty = base.list === code && !same(rows, base.rows);
  // the grid takes the server's values when they arrive for another list, or when nothing was changed (a refetch after saving)
  useEffect(() => {
    if (!values.data || values.data.list !== code.toUpperCase().replace(/-/g, '_')) return;
    const next = fromServer(values.data.rows);
    const seen = Object.fromEntries(values.data.rows.map((r) => [r.code, `${r.id}:${r.rowVersion}`]));
    if (base.list !== code || same(rows, base.rows)) setRows(next);
    setBase({ list: code, rows: next, seen });
  }, [values.data]);
  useEffect(() => { if (!code && lists.data?.rows?.length) setF((x) => ({ ...x, list: lists.data.rows[0].code })); }, [lists.data, code]);
  useEffect(() => { toUrl(f); }, [f]);
  useEffect(() => { const back = () => setF(fromUrl()); window.addEventListener('popstate', back); return () => window.removeEventListener('popstate', back); }, []);
  useEffect(() => { if (!dirty) return undefined; const warn = (e) => { e.preventDefault(); e.returnValue = ''; }; window.addEventListener('beforeunload', warn); return () => window.removeEventListener('beforeunload', warn); }, [dirty]);
  const shown = useMemo(() => {
    const q = f.q.trim().toLowerCase();
    return rows.map((r, i) => ({ r, i })).filter(({ r }) => (r.isNew || f.show === 'all' || (f.show === 'active') === r.active)
      && (r.isNew || !q || `${r.code} ${r.labelEn} ${r.labelHi}`.toLowerCase().includes(q)));
  }, [rows, f.q, f.show]);
  if (lists.error?.status === 403) return <NoPermission what="the lookup lists" permission="mdm.lookup.edit" />;
  if (lists.isError) return <ErrorState error={lists.error} onRetry={lists.refetch} />;
  if (lists.isPending) return <Skeleton label={t('lookupListManager.loadingTheLookupLists')} rows={3} />;
  const canEdit = lists.data.canEdit;
  const fields = error?.fields ?? {};
  const set = (i, p) => setRows(rows.map((r, j) => (j === i ? { ...r, ...p } : r)));
  const move = (i, d) => { const j = i + d; if (j < 0 || j >= rows.length) return; const next = [...rows]; [next[i], next[j]] = [next[j], next[i]]; setRows(next); };
  const choose = (next) => {
    if (next === code) return;
    if (dirty) { setAsked(next); return; }
    setF({ ...f, list: next }); setNote(null); setError(null); setAsked(null);
  };
  const discard = (next = code) => { setRows(base.rows); setError(null); setNote(null); setAsked(null); if (next !== code) setF({ ...f, list: next }); };
  const reload = async () => { setError(null); setNote(null); const out = await values.refetch(); if (out.data) { const next = fromServer(out.data.rows); setRows(next); setBase({ list: code, rows: next, seen: Object.fromEntries(out.data.rows.map((r) => [r.code, `${r.id}:${r.rowVersion}`])) }); } };
  const save = async (e) => {
    e.preventDefault();
    if (busy) return;
    setNote(null);
    const problems = checkList(rows, reason, t);
    if (Object.keys(problems).length) { setError({ form: t('lookupListManager.correctTheFields'), fields: problems }); return; }
    setBusy(true); setError(null);
    const body = { values: rows.filter((r) => r.code.trim()).map((r, i) => ({ code: r.code.trim().toUpperCase(), labelEn: r.labelEn.trim(), labelHi: r.labelHi.trim() || null, sortOrder: (i + 1) * 10, active: r.active })), reason: reason.trim(), seen: base.seen };
    try {
      const out = await mdm.saveList(code, body, keyOf(JSON.stringify([code, body])));
      const next = fromServer(out.rows);
      setRows(next); setBase({ list: code, rows: next, seen: Object.fromEntries(out.rows.map((r) => [r.code, `${r.id}:${r.rowVersion}`])) });
      setNote(t('lookupListManager.savedNote', { added: out.added, changed: out.changed, inactivated: out.inactivated, at: formatDateTime(new Date().toISOString()) })); setReason('');
      qc.invalidateQueries({ queryKey: ['mdm'] });
    } catch (err) {
      if (!err?.status) setError({ form: t('lookupListManager.notSent'), fields: {} });
      else if (err.status === 409) setError({ ...errorInfo(err), conflict: true });
      else setError(errorInfo(err));
    } finally { setBusy(false); }
  };
  const list = lists.data.rows.find((l) => l.code === code);
  const total = rows.filter((r) => !r.isNew).length;
  const active = rows.filter((r) => !r.isNew && r.active).length;
  const changes = rows.filter((r) => r.isNew && (r.code.trim() || r.labelEn.trim())).length + base.rows.filter((b) => { const r = rows.find((x) => !x.isNew && x.code === b.code); return r && (r.labelEn !== b.labelEn || r.labelHi !== b.labelHi || r.active !== b.active); }).length;
  const reordered = dirty && changes === 0;
  const summary = [f.q && t('lookupListManager.sumSearch', { q: f.q }), f.show !== 'all' && t(`lookupListManager.show_${f.show}`)].filter(Boolean).join(' · ') || t('lookupListManager.none');
  const labelOf = (p) => { const m = /^values\.(\d+)\.(\w+)$/.exec(p); if (!m) return t('lookupListManager.reason'); const r = rows[Number(m[1])]; return t('lookupListManager.rowLabel', { row: Number(m[1]) + 1, code: r?.code || t('lookupListManager.newValue'), field: m[2] === 'code' ? t('lookupListManager.code2') : t('lookupListManager.labelEnglish') }); };
  const cellError = (p) => (fields[p] ? { 'aria-invalid': true, 'aria-describedby': `${p.replace(/\./g, '-')}-err` } : {});
  const older = values.isError && rows.length > 0;
  return (
    <section aria-labelledby="llm-title" data-testid="mdm-lookup-manager" className="llm">
      <PageHeader id="llm-title" title={t('lookupListManager.lookupListManager')} subtitle={t('lookupListManager.theValuesEveryForm')} />
      <div className="llm-filters">
        <Field label={t('lookupListManager.list')} name="list" error={null}><select value={code} onChange={(e) => choose(e.target.value)} data-testid="llm-list">{lists.data.rows.map((l) => <option key={l.code} value={l.code}>{l.name} ({l.values})</option>)}</select></Field>
        <Field label={t('lookupListManager.search')} name="q" error={null}><input type="search" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} placeholder={t('lookupListManager.searchHint')} data-testid="llm-q" /></Field>
        <Field label={t('lookupListManager.showLabel')} name="show" error={null}><select value={f.show} onChange={(e) => setF({ ...f, show: e.target.value })} data-testid="llm-show">{SHOWS.map((s) => <option key={s} value={s}>{t(`lookupListManager.show_${s}`)}</option>)}</select></Field>
      </div>
      {asked && <div className="mdm-banner llm-ask" role="alert" data-testid="llm-unsaved"><p>{t('lookupListManager.unsavedSwitch', { n: changes || 1 })}</p><div className="actions"><button type="button" className="btn" onClick={() => setAsked(null)} data-testid="llm-stay">{t('lookupListManager.stay')}</button><button type="button" className="btn btn-primary" onClick={() => discard(asked)} data-testid="llm-discard">{t('lookupListManager.discardAndSwitch')}</button></div></div>}
      {list && <p className="muted small">{t('lookupListManager.code', { code: list.code ?? '' })}{list.nameHi ? ` · ${list.nameHi}` : ''}{list.system ? ' ' + t('lookupListManager.systemList') : ''} · <Link to={`/admin/master-data/common/lookups?lookups.filter=${encodeURIComponent(list.code)}`}>{t('lookupListManager.openRegister')}</Link></p>}
      {(values.data || older) && <dl className="llm-totals" aria-label={t('lookupListManager.totals')} data-testid="llm-totals">
        <div><dt>{t('lookupListManager.totalValues')}</dt><dd data-testid="llm-total">{total}</dd></div>
        <div><dt>{t('lookupListManager.activeValues')}</dt><dd data-testid="llm-active">{active}</dd></div>
        <div><dt>{t('lookupListManager.offValues')}</dt><dd data-testid="llm-off">{total - active}</dd></div>
        <div><dt>{t('lookupListManager.shownValues')}</dt><dd data-testid="llm-shown">{shown.filter(({ r }) => !r.isNew).length}</dd></div>
        <div><dt>{t('lookupListManager.filters')}</dt><dd data-testid="llm-summary">{summary}</dd></div>
        {canEdit && <div><dt>{t('lookupListManager.unsaved')}</dt><dd data-testid="llm-dirty">{dirty ? (reordered ? t('lookupListManager.orderChanged') : changes) : t('lookupListManager.noneUnsaved')}</dd></div>}
      </dl>}
      {note && <p className="mdm-banner" role="status" data-testid="llm-note">{note}</p>}
      {older && <div className="mdm-banner llm-stale" role="alert" data-testid="llm-stale"><p>{t('lookupListManager.stale')}</p><button type="button" className="btn" onClick={() => values.refetch()} data-testid="llm-retry">{t('lookupListManager.tryAgain')}</button></div>}
      {values.isPending && code ? <Skeleton label={t('lookupListManager.loadingTheValues')} rows={4} /> : values.isError && !older ? <ErrorState error={values.error} onRetry={values.refetch} /> : (
        <form onSubmit={save} aria-label={t('lookupListManager.valuesOfTheList')} noValidate>
          <ErrorSummary formError={error?.form ? { form: error.form, correlationId: error.correlationId } : null} errors={fields} labelOf={labelOf} />
          {error?.conflict && <div className="actions"><button type="button" className="btn" onClick={reload} data-testid="llm-reload">{t('lookupListManager.reloadTheirs')}</button></div>}
          {rows.length === 0 ? <EmptyState compact title={t('lookupListManager.noValueYet')} message={canEdit ? t('lookupListManager.addTheFirst') : ''} /> : shown.length === 0 ? <p className="muted" data-testid="llm-empty">{t('lookupListManager.noneMatch')}</p> : (
            <div className="table-wrap" tabIndex={0} role="region" aria-label={t('lookupListManager.values')}><table className="grid llm-grid"><thead><tr><th>{t('lookupListManager.code2')}</th><th>{t('lookupListManager.labelEnglish')}</th><th>{t('lookupListManager.labelHindi')}</th><th>{t('lookupListManager.active')}</th>{canEdit && <th><span className="sr-only">{t('lookupListManager.order')}</span></th>}</tr></thead>
              <tbody>{shown.map(({ r, i }) => (
                <tr key={`${i}-${r.isNew ? 'n' : r.code}`} className={r.active ? '' : 'muted'} data-testid="llm-row">
                  <th scope="row" data-label={t('lookupListManager.code2')}>{r.isNew && canEdit ? <><input id={`f-values-${i}-code`} aria-label={t('lookupListManager.codeOfRow', { row: i + 1 })} value={r.code} maxLength={30} onChange={(e) => set(i, { code: e.target.value.toUpperCase() })} data-testid="llm-code" {...cellError(`values.${i}.code`)} />{fields[`values.${i}.code`] && <span className="field-error" id={`values-${i}-code-err`}>{fields[`values.${i}.code`]}</span>}</> : r.code}</th>
                  <td data-label={t('lookupListManager.labelEnglish')}>{canEdit ? <><input id={`f-values-${i}-labelEn`} aria-label={t('lookupListManager.enOf', { code: r.code || t('lookupListManager.newValue') })} value={r.labelEn} maxLength={80} onChange={(e) => set(i, { labelEn: e.target.value })} data-testid="llm-en" {...cellError(`values.${i}.labelEn`)} />{fields[`values.${i}.labelEn`] && <span className="field-error" id={`values-${i}-labelEn-err`}>{fields[`values.${i}.labelEn`]}</span>}</> : r.labelEn}</td>
                  <td data-label={t('lookupListManager.labelHindi')}>{canEdit ? <input aria-label={t('lookupListManager.hiOf', { code: r.code || t('lookupListManager.newValue') })} lang="hi" value={r.labelHi} maxLength={80} onChange={(e) => set(i, { labelHi: e.target.value })} data-testid="llm-hi" /> : r.labelHi || '—'}</td>
                  <td data-label={t('lookupListManager.active')}>{canEdit ? <label className="llm-check"><input type="checkbox" checked={r.active} onChange={(e) => set(i, { active: e.target.checked })} data-testid="llm-on" /><span>{r.active ? t('lookupListManager.yes') : t('lookupListManager.no')}</span><span className="sr-only"> {t('lookupListManager.activeOf', { code: r.code || t('lookupListManager.newValue') })}</span></label> : r.active ? t('lookupListManager.yes') : t('lookupListManager.no')}</td>
                  {canEdit && <td data-label={t('lookupListManager.order')} className="llm-move"><button type="button" className="btn btn-small" aria-label={t('lookupListManager.moveUp', { code: r.code || t('lookupListManager.newValue') })} disabled={i === 0} onClick={() => move(i, -1)}>↑</button><button type="button" className="btn btn-small" aria-label={t('lookupListManager.moveDown', { code: r.code || t('lookupListManager.newValue') })} disabled={i === rows.length - 1} onClick={() => move(i, 1)}>↓</button></td>}
                </tr>))}</tbody></table></div>
          )}
          {canEdit && <>
            <button type="button" className="btn btn-small" onClick={() => setRows([...rows, blank()])} data-testid="llm-add">{t('lookupListManager.addAValue')}</button>
            <Field label={t('lookupListManager.reasonRequiredMin5')} name="reason" error={{ fields }}><textarea id="f-reason" rows="2" value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} data-testid="llm-reason" /></Field>
            <div className="actions"><button type="button" className="btn" onClick={() => discard()} disabled={!dirty || busy} data-testid="llm-undo">{t('lookupListManager.undoChanges')}</button><button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy} data-testid="llm-save">{busy ? t('lookupListManager.saving') : t('lookupListManager.saveTheList')}</button></div>
          </>}
        </form>
      )}
    </section>
  );
}
