import CollectionTable from '../core/components/CollectionTable.jsx';
import '../core/pages/setup.css';
import Truncate from '../../platform/design/Truncate.jsx';
import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { formatDate, formatDateTime } from '../../platform/format.js';
import { Field, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { CATEGORIES, STATUS, download, keyMaker, pol } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';
import './PolicyRegisterPage.css';

const pVersionsFields = [
  { key: 'version', label: 'policyRegister.version', type: 'number' },
  { key: 'status', label: 'policyRegister.status', type: 'status' },
  { key: 'effectiveFrom', label: 'policyRegister.effective2', type: 'date' },
  { key: 'recipients', label: 'policyRegister.recipients', type: 'number', value: row => row.stats?.recipients },
  { key: 'percent', label: 'policyRegister.acknowledged', type: 'number', value: row => row.stats?.percent },
  { key: 'changeSummary', label: 'policyRegister.whatChanged' },
];
const acksDataRowsFields = [
  { key: 'name', label: 'policyRegister.person' },
  { key: 'status', label: 'policyRegister.status', type: 'status' },
  { key: 'dueAt', label: 'policyRegister.dueIst', type: 'date' },
  { key: 'acknowledgedAt', label: 'policyRegister.acknowledgedIst', type: 'date' },
  { key: 'quizScore', label: 'policyRegister.quiz', type: 'number' },
  { key: 'reminders', label: 'policyRegister.reminders', type: 'number' },
];


// Policy Register and the policy page (part 05.05, section 7.1): every policy with its category, owner, version, status, effective and review dates and the acknowledgement percentage; opening one shows its versions,
// who it applies to, who has acknowledged it, the requirements tagged for controls, and the actions of its owner (edit the draft, start a revision, compare versions, archive).
// The filters, the page size, the page and the open policy live in the address, so a reload, a shared link or Back shows the same register; opening a policy adds a step to the history and Back closes it. The server
// filters and pages (limit and offset) and its total and status counts are for the whole filtered register. A refresh that fails keeps the list and says how old it is.
const STATUSES = ['DRAFT', 'PUBLISHED', 'ACTIVE', 'UNDER_REVISION', 'ARCHIVED'];
const SIZES = [25, 50, 100];
const REVIEW = { overdue: ['REJECTED', 'Review overdue'], due: ['IN_REVIEW', 'Review due soon'] };
const fromUrl = () => {
  const s = new URLSearchParams(window.location.search);
  const limit = SIZES.includes(Number(s.get('limit'))) ? Number(s.get('limit')) : 25;
  return {
    q: (s.get('q') ?? '').slice(0, 80),
    category: CATEGORIES.some(([k]) => k === s.get('category')) ? s.get('category') : '',
    status: STATUSES.includes(s.get('status')) ? s.get('status') : '',
    review: ['due', 'overdue'].includes(s.get('review')) ? s.get('review') : '',
    limit,
    page: Math.max(1, Number.parseInt(s.get('page') ?? '1', 10) || 1),
    id: /^\d+$/.test(s.get('id') ?? '') ? Number(s.get('id')) : null,
  };
};
const KEYS = ['q', 'category', 'status', 'review'];
const toUrl = (f) => {
  const s = new URLSearchParams();
  for (const k of KEYS) if (f[k]) s.set(k, f[k]);
  if (f.limit !== 25) s.set('limit', String(f.limit));
  if (f.page > 1) s.set('page', String(f.page));
  if (f.id) s.set('id', String(f.id));
  const search = s.toString();
  return `${window.location.pathname}${search ? `?${search}` : ''}`;
};
const scopeText = (a = {}) => (a.all ? 'Everyone' : [a.departments?.length && `${a.departments.length} department(s)`, a.roles?.length && `roles ${a.roles.join(', ')}`, a.sites?.length && `${a.sites.length} site(s)`, a.projects?.length && `${a.projects.length} project(s)`].filter(Boolean).join('; ') || 'Not set');

function Detail({ id, onClose, onChanged }) {
  const t = useT('pol');
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['pol', 'policy', id], queryFn: () => pol.get(id), retry: false });
  const [versionId, setVersionId] = useState(null);
  const acks = useQuery({ queryKey: ['pol', 'acks', id, versionId], queryFn: () => pol.acks(id, versionId ? { versionId } : {}), enabled: Boolean(q.data?.current), retry: false });
  const [cmp, setCmp] = useState({ from: '', to: '' });
  const diff = useQuery({ queryKey: ['pol', 'compare', id, cmp.from, cmp.to], queryFn: () => pol.compare(id, cmp.from, cmp.to), enabled: Boolean(cmp.from && cmp.to && cmp.from !== cmp.to), retry: false });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState('');
  const [notice, setNotice] = useState('');
  const [archiving, setArchiving] = useState(false);
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState('');
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');
  const heading = useRef(null);
  const noticeRef = useRef(null);
  const keyOf = useRef(keyMaker()).current;
  useEffect(() => { setVersionId(null); setCmp({ from: '', to: '' }); setError(null); setNotice(''); setArchiving(false); setReason(''); setReasonError(''); setExportError(''); }, [id]);
  useEffect(() => { if (q.data) heading.current?.focus(); }, [q.data?.id]);
  useEffect(() => { if (notice) noticeRef.current?.focus(); }, [notice]);
  if (q.isPending) return <section className="card" data-testid="policy-detail"><Skeleton label={t('policyRegister.loadingThePolicy')} rows={3} /></section>;
  if (q.isError) return <section className="card" data-testid="policy-detail"><ErrorState error={q.error} onRetry={q.refetch} /></section>;
  const p = q.data;
  const run = async (name, fn, done) => {
    if (busy) return;
    setError(null); setNotice(''); setBusy(name);
    try { await fn(); qc.invalidateQueries({ queryKey: ['pol'] }); onChanged?.(); done?.(); } catch (e) { setError(e?.status ? errorInfo(e) : { form: t('policyRegister.notSent') }); } finally { setBusy(''); }
  };
  // the reason is asked on the page (not in a browser prompt), checked before sending, and kept when the request fails
  const archive = () => {
    const why = reason.trim();
    if (why.length < 5) { setReasonError(t('policyRegister.archiveReasonShort')); return; }
    setReasonError('');
    run('archive', () => pol.archive(p.id, why, keyOf(`archive-${p.id}-${why}`)), () => { setArchiving(false); setReason(''); setNotice(t('policyRegister.archivedNotice', { no: p.policyNo })); });
  };
  const revise = () => run('revise', async () => { await pol.revise(p.id, keyOf(`revise-${p.id}`)); navigateTo(`/collab/policies/edit?id=${p.id}`); });
  // the file is the server's (the same version and people as the table); a failure says so and can be tried again
  const exportCsv = async () => {
    setExporting(true); setExportError('');
    try { await download(`/api/v1/pol/policies/${id}/acknowledgements/export${versionId ? `?versionId=${versionId}` : ''}`, 'policy-acknowledgements.csv', t('policyRegister.exportFailed')); } catch (e) { setExportError(e?.message && e.name !== 'TypeError' ? e.message : t('policyRegister.exportFailed')); } finally { setExporting(false); }
  };
  const shown = p.versions.find((v) => v.id === (versionId ?? p.current?.id)) ?? p.current;
  return (
    <article className="card pr-detail" aria-labelledby="pd-title" data-testid="policy-detail">
      <div className="pr-detail-head">
        <h2 id="pd-title" tabIndex={-1} ref={heading}>{p.policyNo} · {p.title}</h2>
        <button type="button" className="btn" onClick={onClose} data-testid="pd-close"><Truncate text={t('policyRegister.close')} /></button>
      </div>
      <p className="muted small">{t(`policyArea.${p.category}`)}{' '}{t('policyRegister.owner', { name: p.owner.name ?? '' })}{p.department ? ` · ${p.department}` : ''} · <StatusBadge status={STATUS[p.status]?.[0] ?? 'DRAFT'} label={STATUS[p.status] ? t(`policyState.${p.status}`) : p.status} /> {p.reviewState && <StatusBadge status={REVIEW[p.reviewState][0]} label={t(`policyState.${p.reviewState}`)} />}</p>
      <p>{t('policyRegister.appliesTo')}{' '}{scopeText(p.applicability)}{t('policyRegister.effective')}{' '}{p.effectiveFrom ? formatDate(p.effectiveFrom) : '—'}{t('policyRegister.reviewBy')}{' '}{p.reviewDue ? formatDate(p.reviewDue) : '—'}.</p>
      {notice && <p role="status" className="notice" tabIndex={-1} ref={noticeRef} data-testid="pd-notice">{notice}</p>}
      {error?.form && <p className="field-error" role="alert" data-testid="pd-error">{error.form}{error.correlationId && <>{' '}{t('policyRegister.correlationId')}{' '}<code>{error.correlationId}</code>)</>}</p>}
      {archiving && (
        <div role="group" aria-labelledby="pd-archive-title" className="pr-archive" data-testid="pd-archive-panel">
          <h3 id="pd-archive-title">{t('policyRegister.archiveTitle')}</h3>
          <label className="field"><span>{t('policyRegister.archiveReason')}</span><textarea rows="2" maxLength={300} value={reason} aria-invalid={reasonError ? true : undefined} aria-describedby={reasonError ? 'pd-archive-error' : undefined} onChange={(e) => setReason(e.target.value)} data-testid="pd-archive-reason" /></label>
          {reasonError && <p className="field-error" id="pd-archive-error" role="alert" data-testid="pd-archive-error">{reasonError}</p>}
          <div className="actions"><button type="button" className="btn btn-danger" onClick={archive} disabled={Boolean(busy)} aria-busy={busy === 'archive'} data-testid="pd-archive-confirm">{busy === 'archive' ? t('policyRegister.archiving') : t('policyRegister.confirmArchive')}</button><button type="button" className="btn" onClick={() => { setArchiving(false); setReasonError(''); }}><Truncate text={t('policyRegister.keepIt')} /></button></div>
        </div>
      )}
      <div className="actions">
        {p.can.edit && <button type="button" className="btn btn-primary" onClick={() => navigateTo(`/collab/policies/edit?id=${p.id}`)} data-testid="pd-edit"><Truncate text={t('policyRegister.editTheDraft')} /></button>}
        {p.can.revise && <button type="button" className="btn btn-primary" onClick={revise} disabled={Boolean(busy)} aria-busy={busy === 'revise'} data-testid="pd-revise">{busy === 'revise' ? t('policyRegister.starting') : t('policyRegister.startANewVersion')}</button>}
        {p.can.archive && !archiving && <button type="button" className="btn" onClick={() => setArchiving(true)} data-testid="pd-archive"><Truncate text={t('policyRegister.archive')} /></button>}
        {p.can.tag && p.status !== 'ARCHIVED' && <button type="button" className="btn" onClick={() => navigateTo(`/collab/policies/edit?id=${p.id}&tab=requirements`)} data-testid="pd-requirements">{t('policyRegister.requirementsN', { n: p.requirements ?? 0 })}</button>}
      </div>
      <h3>{t('policyRegister.versions')}</h3>
      <CollectionTable t={t} title={t('policyRegister.versions')} rows={p.versions}
        fields={pVersionsFields} className="grid">
        {(v) => <tr key={v.id} className={shown?.id === v.id ? 'is-selected' : ''} data-testid="pd-version"><th scope="row" data-label={t('policyRegister.version')}><button type="button" className="link-button" aria-pressed={shown?.id === v.id} aria-label={t('policyRegister.showVersion', { version: v.version })} onClick={() => setVersionId(v.id)}>{v.version}</button></th><td data-label={t('policyRegister.status')}><StatusBadge status={STATUS[v.status]?.[0] ?? 'DRAFT'} label={STATUS[v.status] ? t(`policyState.${v.status}`) : v.status} /></td><td data-label={t('policyRegister.effective2')}>{v.effectiveFrom ? formatDate(v.effectiveFrom) : '—'}</td>
            <td data-label={t('policyRegister.recipients')}>{v.stats?.recipients ?? '—'}</td><td data-label={t('policyRegister.acknowledged')}>{v.stats ? <><span className="cc-bar" role="img" aria-label={`${v.stats.percent} percent`}><i style={{ width: `${v.stats.percent}%` }} /></span> {v.stats.acknowledged} ({v.stats.percent}%)</> : '—'}</td><td data-label={t('policyRegister.whatChanged')}>{v.changeSummary || (v.version === 1 ? t('policyRegister.firstVersion') : '—')}</td></tr>}
      </CollectionTable>
      {p.versions.length > 1 && (
        <section aria-labelledby="pd-compare-title" data-testid="pd-compare"><h3 id="pd-compare-title">{t('policyRegister.compareVersions')}</h3>
          <div className="srch-form"><Field label={t('policyRegister.from')} name="from" error={null}><select value={cmp.from} onChange={(e) => setCmp({ ...cmp, from: e.target.value })} data-testid="cmp-from"><option value="">{t('policyRegister.choose')}</option>{p.versions.map((v) => <option key={v.id} value={v.id}>{t('policyRegister.version2', { version: v.version ?? '' })}</option>)}</select></Field>
            <Field label={t('policyRegister.to')} name="to" error={null}><select value={cmp.to} onChange={(e) => setCmp({ ...cmp, to: e.target.value })} data-testid="cmp-to"><option value="">{t('policyRegister.choose')}</option>{p.versions.map((v) => <option key={v.id} value={v.id}>{t('policyRegister.version2', { version: v.version ?? '' })}</option>)}</select></Field></div>
          {cmp.from && cmp.from === cmp.to && <p className="muted small" role="status">{t('policyRegister.sameVersion')}</p>}
          {diff.data && <Diff d={diff.data} />}
        </section>
      )}
      {p.current && shown && ['PUBLISHED', 'ACTIVE', 'SUPERSEDED'].includes(shown.status) && acks.data && (
        <section aria-labelledby="pd-acks-title" data-testid="pd-acks"><h3 id="pd-acks-title">{t('policyRegister.acknowledgementsVersion', { version: acks.data.version ?? '' })}: {acks.data.stats.acknowledged}{' '}{t('policyRegister.of', { recipients: acks.data.stats.recipients ?? '' })} ({acks.data.stats.percent}%){acks.data.stats.overdue ? `, ${acks.data.stats.overdue} overdue` : ''}</h3>
          <div className="actions"><button type="button" className="btn" onClick={exportCsv} disabled={exporting} aria-busy={exporting} data-testid="pd-export">{exporting ? t('policyRegister.exporting') : exportError ? t('policyRegister.exportAgain') : t('policyRegister.exportRows', { n: acks.data.rows.length, version: acks.data.version ?? '' })}</button></div>
          {exportError && <p className="field-error" role="alert" data-testid="pd-export-error">{exportError}</p>}
          <CollectionTable t={t} title={t('policyRegister.whoAcknowledged')} rows={acks.data.rows}
            fields={acksDataRowsFields} className="grid">
            {(r) => <tr key={r.username} className={r.status === 'OVERDUE' ? 'is-overdue' : ''} data-testid="pd-ack-row"><th scope="row" data-label={t('policyRegister.person')}>{r.name}</th><td data-label={t('policyRegister.status')}>{r.status === 'ACKNOWLEDGED' ? t('policyRegister.acknowledged') : r.status === 'OVERDUE' ? t('policyRegister.overdue') : t('policyRegister.pending')}</td><td data-label={t('policyRegister.due')}>{r.dueAt ? formatDate(r.dueAt) : '—'}</td><td data-label={t('policyRegister.acknowledged')}>{r.acknowledgedAt ? formatDateTime(r.acknowledgedAt) : '—'}</td><td data-label={t('policyRegister.quiz')}>{r.quizScore !== null ? `${r.quizScore}% (${r.attempts} tries)` : '—'}</td><td data-label={t('policyRegister.reminders')}>{r.reminders}{r.escalatedAt ? " " + t('policyRegister.escalated') : ''}</td></tr>}
          </CollectionTable>
        </section>
      )}
    </article>
  );
}

export function Diff({ d }) {
  const t = useT('pol');
  return (
    <div className="diff" data-testid="diff" aria-label={`Version ${d.from.version} compared with version ${d.to.version}`}>
      <p className="muted small">{t('policyRegister.changedAddedRemovedUnchanged', { changed: d.summary.changed ?? '', added: d.summary.added ?? '', removed: d.summary.removed ?? '', same: d.summary.same ?? '' })}</p>
      {d.rows.map((r, i) => r.type === 'same' ? <p key={i} className="diff-same">{r.text}</p> : r.type === 'add' ? <p key={i} className="diff-add" data-testid="diff-add"><span className="sr-only">{t('policyRegister.added')}{' '}</span>{r.text}</p> : r.type === 'del' ? <p key={i} className="diff-del" data-testid="diff-del"><span className="sr-only">{t('policyRegister.removed')}{' '}</span>{r.text}</p>
        : <p key={i} className="diff-change" data-testid="diff-change"><span className="sr-only">{t('policyRegister.changed')}{' '}</span>{r.words.map((w, k) => (w.t === 'same' ? <span key={k}>{w.text} </span> : w.t === 'add' ? <ins key={k}>{w.text} </ins> : <del key={k}>{w.text} </del>))}</p>)}
    </div>
  );
}

export default function PolicyRegisterPage() {
  const t = useT('pol');
  usePageTitle(t('policyRegister.policyRegister'));
  const [f, setF] = useState(fromUrl);
  const [typed, setTyped] = useState(f.q);
  const pushed = useRef(false);
  const results = useRef(null);
  // the address follows the register (replace: a filter is not a step of Back); opening a policy is a step (push)
  useEffect(() => { if (toUrl(f) !== `${window.location.pathname}${window.location.search}`) window.history.replaceState(null, '', toUrl(f)); }, [f]);
  useEffect(() => { const back = () => { pushed.current = false; const n = fromUrl(); setF(n); setTyped(n.q); }; window.addEventListener('popstate', back); return () => window.removeEventListener('popstate', back); }, []);
  // the search waits until typing stops
  useEffect(() => { const h = setTimeout(() => setF((cur) => (cur.q === typed.trim() ? cur : { ...cur, q: typed.trim(), page: 1, id: null })), 300); return () => clearTimeout(h); }, [typed]);
  const params = { q: f.q, category: f.category, status: f.status, review: f.review, limit: f.limit, offset: (f.page - 1) * f.limit };
  const q = useQuery({ queryKey: ['pol', 'register', params], queryFn: () => pol.list(params), retry: false, placeholderData: (p) => p });
  const total = q.data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / f.limit));
  // a page past the end (rows went away, or an old link) moves to the last page there is
  useEffect(() => { if (q.data && !q.isPlaceholderData && f.page > pages) setF((cur) => ({ ...cur, page: pages })); }, [q.data, pages]);
  if (q.error?.status === 403) return <NoPermission what={t('ui.thePolicyRegister')} permission="pol.policy.view_all" />;
  if (q.isError && !q.data) return <ErrorState error={q.error} onRetry={q.refetch} />;
  if (q.isPending) return <Skeleton label={t('policyRegister.loadingTheRegister')} rows={4} />;
  const d = q.data;
  const set = (p) => setF((cur) => ({ ...cur, page: 1, id: null, ...p }));
  const filtered = Boolean(f.q || f.category || f.status || f.review);
  const clear = () => { setTyped(''); set({ q: '', category: '', status: '', review: '' }); };
  const choose = (id) => { window.history.pushState(null, '', toUrl({ ...f, id })); pushed.current = true; setF({ ...f, id }); };
  const close = () => { if (pushed.current) window.history.back(); else setF({ ...f, id: null }); };
  const turn = (page) => { setF({ ...f, page, id: null }); results.current?.focus(); };
  const asOf = q.dataUpdatedAt ? formatDateTime(new Date(q.dataUpdatedAt).toISOString()) : '';
  const offline = q.fetchStatus === 'paused' || (q.isError && q.error?.status === 0);
  const first = (f.page - 1) * f.limit + 1;
  const last = Math.min(total, f.page * f.limit);
  return (
    <section data-setup-page="" aria-labelledby="pr-title" data-testid="policy-register">
      <PageHeader id="pr-title" title={t('policyRegister.policyRegister')} actions={<>{d.canCreate && <button type="button" className="btn btn-primary" onClick={() => navigateTo('/collab/policies/edit')} data-testid="pr-new"><Truncate text={t('policyRegister.newPolicy')} /></button>}</>} />
      <p className="muted small" data-testid="pr-scope">{d.canSeeAll ? t('policyRegister.scopeAll') : t('policyRegister.scopeMine')}</p>
      <form className="srch-form pr-filters" role="search" aria-label={t('policyRegister.filterTheRegister')} onSubmit={(e) => e.preventDefault()}>
        <Field label={t('policyRegister.search')} name="q" error={null}><input type="search" value={typed} onChange={(e) => setTyped(e.target.value)} data-testid="pr-q" /></Field>
        <Field label={t('policyRegister.category')} name="category" error={null}><select value={f.category} onChange={(e) => set({ category: e.target.value })} data-testid="pr-category"><option value="">{t('policyRegister.all')}</option>{CATEGORIES.map(([k]) => <option key={k} value={k}>{t(`policyArea.${k}`)}</option>)}</select></Field>
        <Field label={t('policyRegister.status')} name="status" error={null}><select value={f.status} onChange={(e) => set({ status: e.target.value })} data-testid="pr-status"><option value="">{t('policyRegister.all')}</option>{STATUSES.map((s) => <option key={s} value={s}>{t(`policyState.${s}`)}</option>)}</select></Field>
        <Field label={t('policyRegister.review')} name="review" error={null}><select value={f.review} onChange={(e) => set({ review: e.target.value })} data-testid="pr-review"><option value="">{t('policyRegister.any')}</option><option value="due">{t('policyRegister.dueSoonOrOverdue')}</option><option value="overdue">{t('policyRegister.overdue')}</option></select></Field>
        <Field label={t('policyRegister.rows')} name="limit" error={null}><select value={f.limit} onChange={(e) => set({ limit: Number(e.target.value) })} data-testid="pr-limit">{SIZES.map((n) => <option key={n} value={n}>{n}</option>)}</select></Field>
        {filtered && <button type="button" className="btn" onClick={clear} data-testid="pr-clear"><Truncate text={t('policyRegister.clearFilters')} /></button>}
      </form>
      <dl className="pr-totals" aria-label={t('policyRegister.totalsFor')} data-testid="pr-totals">
        <div><dt>{t('policyRegister.totalLabel')}</dt><dd data-testid="pr-total-all">{total}</dd></div>
        {STATUSES.map((s) => <div key={s}><dt>{t(`policyState.${s}`)}</dt><dd data-testid={`pr-total-${s}`}>{d.counts[s] ?? 0}</dd></div>)}
      </dl>
      <p className="muted small" role="status" data-testid="pr-status-line">{total === 0 ? t('policyRegister.showingNone') : t('policyRegister.showing', { first, last, total })}{' '}{offline ? t('policyRegister.offline', { at: asOf }) : q.isError ? t('policyRegister.stale', { at: asOf }) : q.isFetching ? t('policyRegister.updating') : t('policyRegister.asOf', { at: asOf })}{' '}{(q.isError || offline) && <button type="button" className="btn btn-small" onClick={() => q.refetch()} data-testid="pr-retry"><Truncate text={t('policyRegister.tryAgain')} /></button>}</p>
      <h2 id="pr-results" className="sr-only" tabIndex={-1} ref={results}>{t('policyRegister.policies')}</h2>
      {d.rows.length === 0 ? <EmptyState title={t('policyRegister.noPolicyMatches')} message={filtered ? t('policyRegister.noneForFilters') : t('policyRegister.writeTheFirst')} action={filtered ? <button type="button" className="btn" onClick={clear} data-testid="pr-clear-empty"><Truncate text={t('policyRegister.clearFilters')} /></button> : d.canCreate ? <button type="button" className="btn btn-primary" onClick={() => navigateTo('/collab/policies/edit')}><Truncate text={t('policyRegister.newPolicy')} /></button> : undefined} /> : (
        <div className="table-wrap" tabIndex={0} role="region" aria-label={t('policyRegister.policies')} aria-busy={q.isFetching}><table className="grid"><thead><tr><th>{t('policyRegister.no')}</th><th>{t('policyRegister.title')}</th><th>{t('policyRegister.category')}</th><th>{t('policyRegister.owner2')}</th><th>{t('policyRegister.version')}</th><th>{t('policyRegister.status')}</th><th>{t('policyRegister.effective2')}</th><th>{t('policyRegister.reviewBy2')}</th><th>{t('policyRegister.acknowledged')}</th><th>{t('policyRegister.requirements')}</th></tr></thead>
          <tbody>{d.rows.map((r) => (
            <tr key={r.id} className={f.id === r.id ? 'is-selected' : ''} data-testid="pr-row">
              <th scope="row" data-label={t('policyRegister.no')}>{r.policyNo}</th>
              <td data-label={t('policyRegister.title')}><button type="button" className="link-button" onClick={() => choose(r.id)} aria-current={f.id === r.id ? 'true' : undefined} data-testid="pr-open">{r.title}</button></td>
              <td data-label={t('policyRegister.category')}>{t(`policyArea.${r.category}`)}</td><td data-label={t('policyRegister.owner2')}>{r.owner.name}</td><td data-label={t('policyRegister.version')}>{r.currentVersion ?? '—'}</td>
              <td data-label={t('policyRegister.status')}><StatusBadge status={STATUS[r.status]?.[0] ?? 'DRAFT'} label={STATUS[r.status] ? t(`policyState.${r.status}`) : r.status} /></td>
              <td data-label={t('policyRegister.effective2')}>{r.effectiveFrom ? formatDate(r.effectiveFrom) : '—'}</td>
              <td data-label={t('policyRegister.reviewBy2')}>{r.reviewDue ? formatDate(r.reviewDue) : '—'} {r.reviewState && <StatusBadge status={REVIEW[r.reviewState][0]} label={REVIEW[r.reviewState][1]} />}</td>
              <td data-label={t('policyRegister.acknowledged')}>{r.stats ? <><span className="cc-bar" role="img" aria-label={`${r.stats.percent} percent`}><i style={{ width: `${r.stats.percent}%` }} /></span> {r.stats.percent}{t('policyRegister.of2', { recipients: r.stats.recipients ?? '' })}</> : '—'}</td>
              <td data-label={t('policyRegister.requirements')}>{r.requirements}</td>
            </tr>))}</tbody></table></div>
      )}
      {pages > 1 && (
        <nav className="actions pr-pages" aria-label={t('policyRegister.pages')}>
          <button type="button" className="btn" disabled={f.page <= 1} onClick={() => turn(f.page - 1)} data-testid="pr-prev"><Truncate text={t('policyRegister.previous')} /></button>
          <span data-testid="pr-page">{t('policyRegister.pageOf', { page: f.page, pages })}</span>
          <button type="button" className="btn" disabled={f.page >= pages} onClick={() => turn(f.page + 1)} data-testid="pr-next"><Truncate text={t('policyRegister.next')} /></button>
        </nav>
      )}
      {f.id && <Detail id={f.id} onClose={close} onChanged={q.refetch} />}
    </section>
  );
}
