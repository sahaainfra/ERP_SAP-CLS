import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { ErrorSummary } from '../../platform/forms/index.js';
import { Field, Link, errorInfo, usePageTitle } from '../core/pages/ui.jsx';
import { keyMaker, parseSorRows, rates } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';
import './SchedulesOfRatesPage.css';

// Schedule of Rates (Administration, part 06.06, FR-02): the books (CPWD DSR, state PWD and client SORs) in editions, and the items of the chosen edition with search. The estimator creates a book, adds
// its items (pasted from a spreadsheet, or the Excel import "Schedule of rates items") to the draft edition, puts it in use (the previous edition is superseded) and starts a new edition for the next year.
// An analysis links to an item of an active edition to compare its rate (FR-06).
// P165: the chosen edition and the search are in the address; the new schedule is checked on the page with an error summary, sent once per body and kept on any error; the paste shows what will be sent
// (rows, skipped lines, codes twice) before it goes; putting an edition in use and starting a new one ask on the page; a lost answer says so; a reader sees the books without the keeper's actions.
const STATUS = { DRAFT: 'DRAFT', ACTIVE: 'ACTIVE', SUPERSEDED: 'ARCHIVED' };
const fromUrl = () => { const p = new URLSearchParams(window.location.search); const id = Number(p.get('book')); return { sel: Number.isInteger(id) && id > 0 ? id : null, search: p.get('q') ?? '' }; };

/** What is wrong with a new schedule before it is sent (paths are the server's). */
export function checkBook(form, t) {
  const e = {};
  if (!/^[A-Z0-9][A-Z0-9-]{1,19}$/.test(form.code.trim())) e.code = t('schedulesOfRates.errCode');
  if (form.name.trim().length < 3) e.name = t('schedulesOfRates.errName');
  const y = Number(form.year);
  if (!/^\d{4}$/.test(String(form.year).trim()) || y < 1990 || y > 2100) e.year = t('schedulesOfRates.errYear');
  if (form.region && !/^[A-Z]{2,3}$/.test(form.region.trim())) e.region = t('schedulesOfRates.errRegion');
  return e;
}

/** What a paste will send: the rows, the lines left out (no code or description) and the codes given twice. */
export function pastePreview(text) {
  const lines = String(text ?? '').split(/\r?\n/).filter((l) => l.trim());
  const rows = parseSorRows(text);
  const head = lines.length && /code/i.test(lines[0]) && /desc/i.test(lines[0]) ? 1 : 0;
  const count = new Map();
  for (const r of rows) count.set(r.itemCode, (count.get(r.itemCode) ?? 0) + 1);
  return { rows, skipped: lines.length - head - rows.length, twice: [...count].filter(([, n]) => n > 1).map(([c]) => c) };
}

export default function SchedulesOfRatesPage() {
  const t = useT('mdm');
  usePageTitle(t('schedulesOfRates.scheduleOfRates'));
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['mdm', 'rates', 'books'], queryFn: rates.books, retry: false });
  const [{ sel, search }, setAddr] = useState(fromUrl);
  const setSel = (id) => setAddr({ sel: id, search: '' });
  const setSearch = (s) => setAddr((a) => ({ ...a, search: s }));
  const [text, setText] = useState('');
  const book = useQuery({ queryKey: ['mdm', 'rates', 'book', sel, search], queryFn: () => rates.book(sel, { q: search.trim() || undefined }), enabled: Boolean(sel), retry: false, placeholderData: (x) => (x?.id === sel ? x : undefined) });
  const [form, setForm] = useState(null);
  const [ask, setAsk] = useState(null);
  const [error, setError] = useState(null);
  const [note, setNote] = useState(null);
  const [busy, setBusy] = useState(false);
  const keyOf = useRef(keyMaker()).current;
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    p.delete('book'); p.delete('q');
    if (sel) p.set('book', String(sel));
    if (sel && search.trim()) p.set('q', search.trim());
    const url = `${window.location.pathname}${p.toString() ? `?${p}` : ''}`;
    if (url !== `${window.location.pathname}${window.location.search}`) window.history.replaceState(window.history.state, '', url);
  }, [sel, search]);
  useEffect(() => { const back = () => setAddr(fromUrl()); window.addEventListener('popstate', back); return () => window.removeEventListener('popstate', back); }, []);
  if (q.error?.status === 403) return <NoPermission what="the schedules of rates" permission="mdm.analyse.view" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  if (q.isPending) return <Skeleton label={t('schedulesOfRates.loadingTheSchedules')} rows={4} />;
  const d = q.data;
  const fields = error?.fields ?? {};
  const err = { fields };
  const inv = (k) => (fields[k] ? { 'aria-invalid': true } : {});
  const labelOf = (p) => ({ code: t('schedulesOfRates.codeRequired'), name: t('schedulesOfRates.nameRequired'), year: t('schedulesOfRates.yearRequired'), region: t('schedulesOfRates.state'), authority: t('schedulesOfRates.authority'), reason: t('schedulesOfRates.reason'), items: t('schedulesOfRates.items') }[p] ?? (p.startsWith('items.') ? t('schedulesOfRates.pasteLine', { n: Number(p.split('.')[1]) + 1 }) : p));
  const summary = error ? <ErrorSummary formError={error.form ? { form: error.form, correlationId: error.correlationId } : null} errors={fields} labelOf={labelOf} /> : null;
  const statusLabel = (s) => t(`schedulesOfRates.status_${s}`);
  // one send per body: the key is the same while the body is, so a repeat after a lost answer is done once
  const send = async (tag, body, fn, done) => {
    if (busy) return null;
    setBusy(true); setError(null); setNote(null);
    try {
      const out = await fn(keyOf(JSON.stringify([tag, body])));
      setNote(done(out)); qc.invalidateQueries({ queryKey: ['mdm', 'rates'] });
      return out;
    } catch (e) {
      setError(e?.status ? errorInfo(e) : { form: t('schedulesOfRates.notSent'), fields: {} });
      return null;
    } finally { setBusy(false); }
  };
  const create = async (e) => {
    e.preventDefault();
    const problems = checkBook(form, t);
    if (Object.keys(problems).length) { setError({ form: t('schedulesOfRates.correctTheFields'), fields: problems }); return; }
    const body = { code: form.code.trim(), name: form.name.trim(), authority: form.authority, year: Number(form.year), region: form.region.trim() || null };
    const out = await send('create', body, (key) => rates.createBook(body, key), (x) => t('schedulesOfRates.created', { code: x.code }));
    if (out) { setForm(null); setSel(out.id); }
  };
  const b = sel && book.data?.id === sel ? book.data : null;
  const preview = pastePreview(text);
  const unknown = sel && !d.rows.some((x) => x.id === sel);
  const openAsk = (kind) => { setError(null); setNote(null); setAsk(kind === 'activate' ? { kind, reason: '' } : { kind, year: String((b?.year ?? new Date().getFullYear()) + 1) }); };
  const confirm = async (e) => {
    e.preventDefault();
    if (ask.kind === 'activate') {
      if (ask.reason.trim().length < 5) { setError({ form: t('schedulesOfRates.correctTheFields'), fields: { reason: t('schedulesOfRates.errReason') } }); return; }
      const body = { id: b.id, reason: ask.reason.trim() };
      const out = await send('activate', body, (key) => rates.activate(b.id, body.reason, key), (x) => t('schedulesOfRates.inUse', { code: x.code, edition: x.edition }));
      if (out) setAsk(null);
    } else {
      const y = Number(ask.year);
      if (!/^\d{4}$/.test(ask.year.trim()) || y < 1990 || y > 2100) { setError({ form: t('schedulesOfRates.correctTheFields'), fields: { year: t('schedulesOfRates.errYear') } }); return; }
      const body = { id: b.id, year: y };
      const out = await send('edition', body, (key) => rates.newEdition(b.id, { year: y }, key), (x) => t('schedulesOfRates.editionDraft', { edition: x.edition, year: x.year, items: x.items }));
      if (out) { setAsk(null); setSel(out.id); }
    }
  };
  const paste = async () => {
    const body = { items: preview.rows };
    const out = await send('items', { id: b.id, ...body }, (key) => rates.putItems(b.id, body, key), (x) => t('schedulesOfRates.itemsSaved', { added: x.added, changed: x.changed }));
    if (out) setText('');
  };
  return (
    <section aria-labelledby="sor-title" data-testid="schedules-of-rates" className="fin-page sor-page">
      <PageHeader id="sor-title" title={t('schedulesOfRates.scheduleOfRates')} actions={<>{d.canEdit && <div className="actions-row"><button type="button" className="btn btn-primary btn-small" onClick={() => { setError(null); setNote(null); setAsk(null); setForm({ code: '', name: '', authority: 'CPWD', year: String(new Date().getFullYear()), region: '' }); }} data-testid="sor-new">{t('schedulesOfRates.newSchedule')}</button><Link to="/import">{t('schedulesOfRates.importItemsFromExcel')}</Link></div>}</>} />
      {!d.canEdit && <p className="muted" data-testid="sor-readonly">{t('schedulesOfRates.readOnly')}</p>}
      {note && <p className="mdm-banner" role="status" data-testid="sor-note">{note}</p>}
      {!form && !ask && error && <div data-testid="sor-error">{summary}</div>}
      {form && (
        <form onSubmit={create} aria-label={t('schedulesOfRates.newSchedule')} className="fin-form" data-testid="sor-form" noValidate>
          {summary}
          <div className="mdm-fields">
            <Field label={t('schedulesOfRates.codeRequired')} name="code" error={err} hint={t('schedulesOfRates.codeHint')}><input id="f-code" value={form.code} maxLength={20} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} {...inv('code')} data-testid="sor-f-code" /></Field>
            <Field label={t('schedulesOfRates.nameRequired')} name="name" error={err}><input id="f-name" value={form.name} maxLength={160} onChange={(e) => setForm({ ...form, name: e.target.value })} {...inv('name')} data-testid="sor-f-name" /></Field>
            <Field label={t('schedulesOfRates.authority')} name="authority" error={err}><select id="f-authority" value={form.authority} onChange={(e) => setForm({ ...form, authority: e.target.value })}>{d.authorities.map((a) => <option key={a.code} value={a.code}>{a.label}</option>)}</select></Field>
            <Field label={t('schedulesOfRates.yearRequired')} name="year" error={err} hint={t('schedulesOfRates.yearHint')}><input id="f-year" inputMode="numeric" maxLength={4} value={form.year} onChange={(e) => setForm({ ...form, year: e.target.value })} {...inv('year')} data-testid="sor-f-year" /></Field>
            <Field label={t('schedulesOfRates.state')} name="region" error={err} hint={t('schedulesOfRates.regionHint')}><input id="f-region" value={form.region} maxLength={3} onChange={(e) => setForm({ ...form, region: e.target.value.toUpperCase() })} {...inv('region')} data-testid="sor-f-region" /></Field>
          </div>
          <div className="actions"><button type="button" className="btn" onClick={() => { setForm(null); setError(null); }} disabled={busy}>{t('schedulesOfRates.cancel')}</button><button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy} data-testid="sor-f-save">{busy ? t('schedulesOfRates.sending') : t('schedulesOfRates.create')}</button></div>
        </form>
      )}
      {d.rows.length === 0 ? <EmptyState title={t('schedulesOfRates.noScheduleYet')} message={d.canEdit ? t('schedulesOfRates.createAScheduleFor') : t('schedulesOfRates.theEstimatorKeepsThe')} /> : (
        <div className="table-wrap" tabIndex={0} role="region" aria-label={t('schedulesOfRates.schedules')}><table className="grid"><thead><tr><th>{t('schedulesOfRates.schedule')}</th><th>{t('schedulesOfRates.authority')}</th><th>{t('schedulesOfRates.year')}</th><th>{t('schedulesOfRates.edition')}</th><th>{t('schedulesOfRates.state')}</th><th className="num">{t('schedulesOfRates.items')}</th><th>{t('schedulesOfRates.status')}</th></tr></thead>
          <tbody>{d.rows.map((x) => <tr key={x.id} className={sel === x.id ? 'is-selected' : ''} data-testid="sor-book"><th scope="row" data-label={t('schedulesOfRates.schedule')}><button type="button" className="btn btn-small" aria-pressed={sel === x.id} onClick={() => { setSel(x.id); setText(''); setAsk(null); setError(null); }} data-testid="sor-open">{x.code}</button> {x.name}</th><td data-label={t('schedulesOfRates.authority')}>{x.authorityLabel}</td><td data-label={t('schedulesOfRates.year')}>{x.year}</td><td data-label={t('schedulesOfRates.edition')}>{x.edition}</td><td data-label={t('schedulesOfRates.state')}>{x.region ?? '—'}</td><td className="num" data-label={t('schedulesOfRates.items')}>{x.items}</td><td data-label={t('schedulesOfRates.status')}><StatusBadge status={STATUS[x.status]} label={statusLabel(x.status)} /></td></tr>)}</tbody></table></div>)}
      {unknown && book.isError && <p className="mdm-banner" role="alert" data-testid="sor-unknown">{t('schedulesOfRates.unknownBook')} <button type="button" className="btn btn-small" onClick={() => setSel(null)}>{t('schedulesOfRates.close')}</button></p>}
      {sel && !(unknown && book.isError) && (!b && book.isPending ? <Skeleton label={t('schedulesOfRates.loadingTheItems')} rows={4} /> : !b && book.isError ? <ErrorState error={book.error} onRetry={book.refetch} /> : b && (
        <div data-testid="sor-detail">
          <h2>{b.code} {b.year}{' '}{t('schedulesOfRates.edition2', { edition: b.edition ?? '' })}: {b.name}</h2>
          <p className="muted small" data-testid="sor-state">{statusLabel(b.status)} · {t('schedulesOfRates.itemCount', { n: b.items })}</p>
          {d.canEdit && !ask && (
            <div className="actions-row">
              {b.status === 'DRAFT' && <button type="button" className="btn btn-primary btn-small" disabled={!b.items || busy} onClick={() => openAsk('activate')} data-testid="sor-activate">{t('schedulesOfRates.putInUse')}</button>}
              {b.status !== 'DRAFT' && <button type="button" className="btn btn-small" disabled={busy} onClick={() => openAsk('edition')} data-testid="sor-edition">{t('schedulesOfRates.newEdition')}</button>}
            </div>)}
          {b.status === 'DRAFT' && !b.items && d.canEdit && <p className="muted small" data-testid="sor-no-items">{t('schedulesOfRates.addItemsFirst')}</p>}
          {ask && (
            <form onSubmit={confirm} className="fin-form" aria-label={ask.kind === 'activate' ? t('schedulesOfRates.putInUse') : t('schedulesOfRates.newEdition')} data-testid="sor-ask" noValidate>
              <p>{ask.kind === 'activate' ? t('schedulesOfRates.activateAsk', { code: b.code, edition: b.edition, n: b.items }) : t('schedulesOfRates.editionAsk', { code: b.code, n: b.items })}</p>
              {summary}
              {ask.kind === 'activate'
                ? <Field label={t('schedulesOfRates.reason')} name="reason" error={err}><input id="f-reason" value={ask.reason} maxLength={300} onChange={(e) => setAsk({ ...ask, reason: e.target.value })} {...inv('reason')} data-testid="sor-reason" /></Field>
                : <Field label={t('schedulesOfRates.yearRequired')} name="year" error={err}><input id="f-year" inputMode="numeric" maxLength={4} value={ask.year} onChange={(e) => setAsk({ ...ask, year: e.target.value })} {...inv('year')} data-testid="sor-ed-year" /></Field>}
              <div className="actions"><button type="button" className="btn" onClick={() => { setAsk(null); setError(null); }} disabled={busy}>{t('schedulesOfRates.cancel')}</button><button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy} data-testid="sor-confirm">{busy ? t('schedulesOfRates.sending') : ask.kind === 'activate' ? t('schedulesOfRates.putInUse') : t('schedulesOfRates.startEdition')}</button></div>
            </form>)}
          {b.canEdit && (
            <div className="fin-form" data-testid="sor-paste">
              <Field label={t('schedulesOfRates.pasteItemsItemCode')} name="items" error={err}><textarea id="f-items" rows={5} value={text} onChange={(e) => setText(e.target.value)} data-testid="sor-text" /></Field>
              {text.trim() && <p className="small" role="status" data-testid="sor-preview">{t('schedulesOfRates.preview', { n: preview.rows.length, skipped: preview.skipped })}{preview.twice.length ? ` ${t('schedulesOfRates.twice', { codes: preview.twice.join(', ') })}` : ''}</p>}
              <div className="actions-row"><button type="button" className="btn btn-small" disabled={!preview.rows.length || preview.twice.length > 0 || busy} aria-busy={busy} onClick={paste} data-testid="sor-add">{busy ? t('schedulesOfRates.sending') : t('schedulesOfRates.addItems', { n: preview.rows.length })}</button></div>
            </div>)}
          <div className="filters" role="search"><Field label={t('schedulesOfRates.search')} name="sq" error={null}><input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t('schedulesOfRates.itemCodeOrWords')} data-testid="sor-q" /></Field></div>
          {b.rows.length === 0 ? <div data-testid="sor-empty"><EmptyState compact title={t('schedulesOfRates.noItem')} message={search.trim() ? t('schedulesOfRates.noItemMatches') : b.canEdit ? t('schedulesOfRates.pasteTheItemsAbove') : t('schedulesOfRates.noItemsInEdition')} /></div> : (
            <div className="table-wrap" tabIndex={0} role="region" aria-label={t('schedulesOfRates.items')}><table className="grid"><thead><tr><th>{t('schedulesOfRates.item')}</th><th>{t('schedulesOfRates.description')}</th><th>{t('schedulesOfRates.unit')}</th><th className="num">{t('schedulesOfRates.rate')}</th></tr></thead>
              <tbody>{b.rows.map((s) => <tr key={s.id} data-testid="sor-item"><th scope="row" data-label={t('schedulesOfRates.item')}>{s.itemCode}</th><td data-label={t('schedulesOfRates.description')} className={s.parentCode ? 'sor-child' : undefined}>{s.description}</td><td data-label={t('schedulesOfRates.unit')}>{s.uom ?? ''}</td><td className="num" data-label={t('schedulesOfRates.rate')}>{s.rate != null ? Number(s.rate).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 4 }) : ''}</td></tr>)}</tbody></table></div>)}
          <p className="muted small" data-testid="sor-count">{t('schedulesOfRates.ofShownSearchTo', { rowsCount: b.rows.length, total: b.total })}</p>
        </div>))}
    </section>
  );
}
