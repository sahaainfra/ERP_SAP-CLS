import CollectionTable from '../core/components/CollectionTable.jsx';
import '../core/pages/setup.css';
import Truncate from '../../platform/design/Truncate.jsx';
import { ActionBar } from '../../platform/forms/layout.jsx';
import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { formatDate, formatDateTime } from '../../platform/format.js';
import { authHeaders } from '../../platform/api/index.js';
import { INSTR_STATUS, PRIORITY, comm } from '../../platform/messages/Comm.jsx';
import { Field, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';
import './InstructionRegisterPage.css';

const recipientsFields = [
  { key: 'name', label: 'instructionRegister.person' },
  { key: 'acknowledgedAt', label: 'instructionRegister.acknowledged', type: 'date' },
  { key: 'response', label: 'instructionRegister.answer' },
];


// Instruction Register (part 05.04, section 7.3): the instructions a person sent (or all of them, for those who may see all): sender, recipients, acknowledgement percentage, overdue. A parameter panel, KPI tiles and a bar
// for each instruction, drill-down to the recipients and the message, CSV export that honours the filters, and cancel for the sender.
// The filters, the page and the open instruction live in the address, so a reload, a shared link or Back opens the same register. Opening an instruction adds a step to the history: Back closes it.
// The server filters and pages (limit and offset); the totals are the server's for the whole filtered register, and the export sends the same filters. The dates are calendar days in India time (IST).
const PAGE = 25;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const fromUrl = () => {
  const s = new URLSearchParams(window.location.search);
  const day = (k) => (DAY.test(s.get(k) ?? '') ? s.get(k) : '');
  return {
    view: s.get('view') === 'all' ? 'all' : 'sent',
    status: INSTR_STATUS[s.get('status')] ? s.get('status') : '',
    priority: PRIORITY[s.get('priority')] ? s.get('priority') : '',
    overdue: s.get('overdue') === '1' ? '1' : '',
    q: (s.get('q') ?? '').slice(0, 80),
    from: day('from'), to: day('to'),
    page: Math.max(1, Number.parseInt(s.get('page') ?? '1', 10) || 1),
    open: /^\d+$/.test(s.get('open') ?? '') ? Number(s.get('open')) : null,
  };
};
const KEYS = ['view', 'status', 'priority', 'overdue', 'q', 'from', 'to'];
const toUrl = (f) => {
  const s = new URLSearchParams();
  for (const k of KEYS) if (f[k] && !(k === 'view' && f[k] === 'sent')) s.set(k, f[k]);
  if (f.page > 1) s.set('page', String(f.page));
  if (f.open) s.set('open', String(f.open));
  const search = s.toString();
  return `${window.location.pathname}${search ? `?${search}` : ''}`;
};
const filtersOf = (f) => Object.fromEntries(KEYS.map((k) => [k, f[k]]).filter(([, v]) => v));

function Detail({ id, onCancelled }) {
  const t = useT('msg');
  const detail = useQuery({ queryKey: ['comm', 'instruction', id], queryFn: () => comm.instruction(id), retry: false });
  const heading = useRef(null);
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  useEffect(() => { if (detail.data) heading.current?.focus(); }, [detail.data?.id]);
  if (detail.isPending) return <section className="card" data-testid="ir-detail"><Skeleton label={t('instructionRegister.loading')} rows={2} /></section>;
  if (detail.isError) return <section className="card" data-testid="ir-detail"><ErrorState error={detail.error} onRetry={detail.refetch} /></section>;
  const d = detail.data;
  // the reason is asked on the page (not in a browser prompt), checked before sending, and the button shows its progress
  const cancel = async (e) => {
    e.preventDefault(); setError(null);
    if (reason.trim().length < 5) { setError(t('instructionRegister.cancelReasonShort')); return; }
    setBusy(true);
    try { await comm.cancelInstruction(d.id, reason.trim()); setCancelling(false); setReason(''); onCancelled(t('instructionRegister.cancelledNotice', { title: d.title })); detail.refetch(); } catch (er) { setError(er?.status ? errorInfo(er).form : t('instructionRegister.notSent')); } finally { setBusy(false); }
  };
  return (
    <section className="card ir-detail" aria-labelledby="ir-detail-title" data-testid="ir-detail">
      <h2 id="ir-detail-title" tabIndex={-1} ref={heading}>{d.title}</h2><p className="muted">{d.excerpt}</p>
      <p className="muted small">{t('instructionRegister.sentBy', { name: d.sender?.name ?? '', at: formatDateTime(d.createdAt) })}</p>
      {d.cancelReason && <p className="muted">{t('instructionRegister.cancelled', { cancelReason: d.cancelReason ?? '' })}</p>}
      {d.recipients && <CollectionTable t={t} title={t('instructionRegister.recipients')} rows={d.recipients}
        fields={recipientsFields} className="grid">
        {(r) => <tr key={r.username} data-testid="ir-recipient"><th scope="row" data-label={t('instructionRegister.person')}>{r.name}</th><td data-label={t('instructionRegister.acknowledged')}>{r.acknowledgedAt ? formatDateTime(r.acknowledgedAt) : t('instructionRegister.notYet')}</td><td data-label={t('instructionRegister.answer')}>{r.response ?? '—'}</td></tr>}
      </CollectionTable>}
      {cancelling && (
        <form className="form-grid" onSubmit={cancel} noValidate aria-label={t('instructionRegister.cancelTheInstruction')} data-testid="ir-cancel-form">
          <Field label={t('instructionRegister.cancelReason')} name="reason" error={error ? { fields: { reason: error } } : null}><textarea id="f-reason" rows="2" maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} data-testid="ir-cancel-reason" /></Field>
          {error && <p className="field-error" role="alert" data-testid="ir-cancel-error">{error}</p>}
          <ActionBar><button type="submit" className="btn btn-danger" disabled={busy} aria-busy={busy} data-testid="ir-cancel-confirm">{busy ? t('instructionRegister.cancelling') : t('instructionRegister.confirmCancel')}</button><button type="button" className="btn" onClick={() => { setCancelling(false); setError(null); }}><Truncate text={t('instructionRegister.keepIt')} /></button></ActionBar>
        </form>
      )}
      <div className="actions"><button type="button" className="btn" onClick={() => navigateTo(`/collab/messages?c=${d.conversationId}&m=${d.messageId}`)}><Truncate text={t('instructionRegister.openTheMessage')} /></button>{['OPEN', 'ESCALATED'].includes(d.status) && !cancelling && <button type="button" className="btn" onClick={() => setCancelling(true)} data-testid="ir-cancel"><Truncate text={t('instructionRegister.cancelTheInstruction')} /></button>}</div>
    </section>
  );
}

export default function InstructionRegisterPage() {
  const t = useT('msg');
  usePageTitle(t('instructionRegister.instructionRegister'));
  const qc = useQueryClient();
  const initial = useRef(fromUrl()).current;
  const [f, setFilters] = useState(initial);
  const [typed, setTyped] = useState(initial.q);
  const [notice, setNotice] = useState('');
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState(null);
  const heading = useRef(null);
  const noticeRef = useRef(null);
  const pushed = useRef(false);
  const badRange = Boolean(f.from && f.to && f.from > f.to);
  const params = { ...filtersOf(f), limit: PAGE, offset: (f.page - 1) * PAGE };
  const q = useQuery({ queryKey: ['comm', 'register', params], queryFn: () => comm.instructions(params), retry: false, placeholderData: (p) => p, enabled: !badRange });
  useEffect(() => { const url = toUrl(f); if (url !== `${window.location.pathname}${window.location.search}`) window.history.replaceState(window.history.state, '', url); }, [f]);
  useEffect(() => { const back = () => { const u = fromUrl(); setFilters(u); setTyped(u.q); pushed.current = false; }; window.addEventListener('popstate', back); return () => window.removeEventListener('popstate', back); }, []);
  // one request when the person stops typing, not one for each letter
  useEffect(() => { if (typed === f.q) return undefined; const id = setTimeout(() => setFilters((c) => ({ ...c, q: typed.slice(0, 80), page: 1 })), 300); return () => clearTimeout(id); }, [typed, f.q]);
  useEffect(() => { if (notice) noticeRef.current?.focus(); }, [notice]);
  const d = q.data;
  const pages = d ? Math.max(1, Math.ceil(d.total / PAGE)) : 1;
  // a page past the end (a shared link after the register changed) goes to the last page
  useEffect(() => { if (d && !q.isPlaceholderData && f.page > pages) setFilters((c) => ({ ...c, page: pages })); }, [d, q.isPlaceholderData, f.page, pages]);

  if (q.error?.status === 403 && (!d || f.view === 'sent')) return <NoPermission what={t('ui.theInstructionRegister')} permission="msg.instruction.send" />;
  if (q.isError && !d) return <ErrorState error={q.error} onRetry={q.refetch} />;
  if (!d) return <Skeleton label={t('instructionRegister.loadingTheRegister')} rows={4} />;
  const set = (p) => setFilters((c) => ({ ...c, ...p, page: 1 }));
  const filtered = Boolean(f.status || f.priority || f.overdue || f.q || f.from || f.to);
  const clear = () => { setTyped(''); setFilters((c) => ({ ...c, status: '', priority: '', overdue: '', q: '', from: '', to: '', page: 1 })); };
  const openRow = (id) => {
    setNotice('');
    if (f.open === id) { closeRow(); return; }
    const next = { ...f, open: id };
    if (f.open) window.history.replaceState(window.history.state, '', toUrl(next)); else { window.history.pushState(window.history.state, '', toUrl(next)); pushed.current = true; }
    setFilters(next);
  };
  const closeRow = () => { if (pushed.current) { window.history.back(); return; } setFilters((c) => ({ ...c, open: null })); };
  const goPage = (p) => { setFilters((c) => ({ ...c, page: p, open: null })); heading.current?.focus(); };
  const exportCsv = async () => {
    setExporting(true); setExportError(null);
    try {
      const qs = new URLSearchParams(filtersOf(f)).toString();
      const res = await fetch(`/api/v1/msg/instructions/export${qs ? `?${qs}` : ''}`, { headers: authHeaders() });
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error?.message ?? t('instructionRegister.exportFailed'));
      const url = URL.createObjectURL(await res.blob());
      Object.assign(document.createElement('a'), { href: url, download: 'instruction-register.csv' }).click();
      URL.revokeObjectURL(url);
    } catch (er) { setExportError(er?.message && er.name !== 'TypeError' ? er.message : t('instructionRegister.exportFailed')); } finally { setExporting(false); }
  };
  const s = d.summary;
  const first = d.total ? (Math.min(f.page, pages) - 1) * PAGE + 1 : 0;
  const last = d.total ? first + d.rows.length - 1 : 0;
  const scope = f.view === 'all' ? t('instructionRegister.scopeAll') : t('instructionRegister.scopeSent');
  const range = f.from || f.to ? t('instructionRegister.range', { from: f.from ? formatDate(`${f.from}T00:00:00+05:30`) : t('instructionRegister.theStart'), to: f.to ? formatDate(`${f.to}T00:00:00+05:30`) : t('instructionRegister.today') }) : t('instructionRegister.allDates');
  const status = q.fetchStatus === 'paused' ? t('instructionRegister.offline') : q.isError ? t('instructionRegister.stale') : q.isFetching ? t('instructionRegister.updating') : d.total ? t('instructionRegister.showingRange', { first, last, total: d.total }) : '';
  return (
    <section data-setup-page="" aria-labelledby="ir-title" data-testid="instruction-register">
      <PageHeader id="ir-title" title={t('instructionRegister.instructionRegister')} subtitle={`${scope} · ${range}`} />
      {notice && <p role="status" className="notice" tabIndex={-1} ref={noticeRef} data-testid="ir-notice">{notice}</p>}
      <form className="srch-form ir-filters" role="search" aria-label={t('instructionRegister.filterTheRegister')} onSubmit={(e) => e.preventDefault()}>
        {d.canAll && <Field label={t('instructionRegister.show')} name="view" error={null}><select value={f.view} onChange={(e) => set({ view: e.target.value })} data-testid="ir-view"><option value="sent">{t('instructionRegister.sentByMe')}</option><option value="all">{t('instructionRegister.allInstructions')}</option></select></Field>}
        <Field label={t('instructionRegister.status')} name="status" error={null}><select value={f.status} onChange={(e) => set({ status: e.target.value })} data-testid="ir-status"><option value="">{t('instructionRegister.any')}</option>{Object.entries(INSTR_STATUS).map(([k, [, l]]) => <option key={k} value={k}>{l}</option>)}</select></Field>
        <Field label={t('instructionRegister.priority')} name="priority" error={null}><select value={f.priority} onChange={(e) => set({ priority: e.target.value })} data-testid="ir-priority"><option value="">{t('instructionRegister.any')}</option>{Object.entries(PRIORITY).map(([k, [, l]]) => <option key={k} value={k}>{l}</option>)}</select></Field>
        <Field label={t('instructionRegister.overdueOnly')} name="overdue" error={null}><select value={f.overdue} onChange={(e) => set({ overdue: e.target.value })} data-testid="ir-overdue"><option value="">{t('instructionRegister.no')}</option><option value="1">{t('instructionRegister.yes')}</option></select></Field>
        <Field label={t('instructionRegister.search')} name="q" error={null}><input type="search" value={typed} maxLength={80} onChange={(e) => setTyped(e.target.value)} data-testid="ir-q" /></Field>
        <Field label={t('instructionRegister.fromIst')} name="from" error={badRange ? { fields: { from: t('instructionRegister.badRange') } } : null}><input id="f-from" type="date" value={f.from} max={f.to || undefined} onChange={(e) => set({ from: e.target.value })} data-testid="ir-from" /></Field>
        <Field label={t('instructionRegister.toIst')} name="to" error={null}><input type="date" value={f.to} min={f.from || undefined} onChange={(e) => set({ to: e.target.value })} data-testid="ir-to" /></Field>
        <button type="button" className="btn" onClick={exportCsv} disabled={exporting || badRange} aria-busy={exporting} data-testid="ir-export">{exporting ? t('instructionRegister.exporting') : exportError ? t('instructionRegister.exportAgain') : t('instructionRegister.exportRows', { n: d.total })}</button>
      </form>
      {exportError && <p className="field-error" role="alert" data-testid="ir-export-error">{exportError}</p>}
      {badRange && <p className="field-error" role="alert" data-testid="ir-range-error">{t('instructionRegister.badRange')}</p>}
      <h2 id="ir-results" tabIndex={-1} ref={heading} className="ir-results-title">{t('instructionRegister.totalsFor')}</h2>
      <dl className="cc-tiles ir-totals" aria-labelledby="ir-results">
        {[['total', t('instructionRegister.sumInstructions'), s.total], ['open', t('instructionRegister.sumOpen'), s.open], ['escalated', t('instructionRegister.sumEscalated'), s.escalated], ['overdue', t('instructionRegister.sumOverdue'), s.overdue], ['average', t('instructionRegister.sumAverage'), `${s.percent}%`]].map(([k, l, v]) => <div key={k} className="cc-tile" data-testid={`ir-sum-${k === 'total' ? 'instructions' : k}`}><dt className="cc-label">{l}</dt><dd className="cc-value num">{v}</dd></div>)}
      </dl>
      <div className="ir-summary">
        <p className="muted small" role="status" data-testid="ir-status-line">{status}{f.q && !q.isFetching ? ` ${t('instructionRegister.matching', { q: f.q })}` : ''}</p>
        {filtered && <button type="button" className="btn" onClick={clear} data-testid="ir-clear"><Truncate text={t('instructionRegister.clearFilters')} /></button>}
      </div>
      {d.rows.length === 0 ? <EmptyState title={t('instructionRegister.noInstructionMatches')} message={filtered ? t('instructionRegister.nothingFiltered') : t('instructionRegister.nothingYet')} action={filtered ? <button type="button" className="btn btn-primary" onClick={clear} data-testid="ir-clear-empty"><Truncate text={t('instructionRegister.clearFilters')} /></button> : <button type="button" className="btn btn-primary" onClick={() => navigateTo('/collab/messages')}><Truncate text={t('instructionRegister.openMessages')} /></button>} /> : (
        <div className="table-wrap" tabIndex={0} role="region" aria-label={t('instructionRegister.instructions')} aria-busy={q.isFetching}><table className="grid"><thead><tr><th>{t('instructionRegister.instruction')}</th><th>{t('instructionRegister.sender')}</th><th>{t('instructionRegister.conversation')}</th><th>{t('instructionRegister.priority')}</th><th>{t('instructionRegister.due')}</th><th>{t('instructionRegister.status')}</th><th>{t('instructionRegister.acknowledged')}</th></tr></thead>
          <tbody>{d.rows.map((r) => (
            <tr key={r.id} className={r.overdue ? 'is-overdue' : ''} data-testid="ir-row">
              <th scope="row" data-label={t('instructionRegister.instruction')}><button type="button" className="link-button" onClick={() => openRow(r.id)} aria-expanded={f.open === r.id} aria-controls={f.open === r.id ? 'ir-detail-title' : undefined} data-testid="ir-open">{r.title}</button></th>
              <td data-label={t('instructionRegister.sender')}>{r.sender.name}</td><td data-label={t('instructionRegister.conversation')}>{r.conversation}</td>
              <td data-label={t('instructionRegister.priority')}><StatusBadge status={PRIORITY[r.priority][0]} label={PRIORITY[r.priority][1]} /></td>
              <td data-label={t('instructionRegister.due')}>{r.dueAt ? formatDateTime(r.dueAt) : '—'}{r.overdue ? " " + t('instructionRegister.overdue') : ''}</td>
              <td data-label={t('instructionRegister.status')}><StatusBadge status={INSTR_STATUS[r.status][0]} label={INSTR_STATUS[r.status][1]} /></td>
              <td data-label={t('instructionRegister.acknowledged')}><span className="cc-bar" aria-hidden="true"><i style={{ width: `${r.percent}%` }} /></span> {r.acknowledged}{' '}{t('instructionRegister.of', { total: r.total ?? '' })} ({r.percent}%)</td>
            </tr>))}</tbody></table></div>
      )}
      {d.total > PAGE && (
        <nav className="pager" aria-label={t('instructionRegister.pages')} data-testid="ir-pager">
          <span>{t('instructionRegister.pageOf', { page: Math.min(f.page, pages), pages })}</span>
          <button type="button" className="btn" disabled={f.page <= 1} onClick={() => goPage(f.page - 1)} data-testid="ir-prev"><Truncate text={t('instructionRegister.newer')} /></button>
          <button type="button" className="btn" disabled={f.page >= pages} onClick={() => goPage(f.page + 1)} data-testid="ir-next"><Truncate text={t('instructionRegister.older')} /></button>
        </nav>
      )}
      {f.open && <Detail key={f.open} id={f.open} onCancelled={(msg) => { setNotice(msg); qc.invalidateQueries({ queryKey: ['comm'] }); }} />}
    </section>
  );
}
