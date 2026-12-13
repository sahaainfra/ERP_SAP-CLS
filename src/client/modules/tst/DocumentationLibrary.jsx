import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Card } from '../../platform/design/Card.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { useFormat, useT } from '../../platform/i18n/index.js';
import { Field, usePageTitle } from '../core/pages/ui.jsx';
import { useSearch } from '../eng/common.js';
import { ExportOutcome, FormErrors, check, useExport } from '../ai/aiParts.jsx';
import { Pager, ParamPanel, PillTabs, SearchField, download, go, post, qs, read } from './common.jsx';

// Part 30.09: Documentation Library (list report, in Help). Every person finds the manuals of their roles, the guides of the modules they
// work in and the training exercises, as PDF or editable DOCX; the counts a person sees are of the manuals they can read (the package-wide
// counts only for those who read every manual). The technical writer generates the package from the build (all manuals in one ZIP) and
// sends the drafts to their owners; an owner approves or rejects many at once (multi-select, a rejection says why), and the page says what
// was decided and what was not. The drift tab shows what changed on the screens since the manuals were made. On a phone the rows are cards,
// the parameters a bottom sheet and "Generate" a full-width button. A search under 2 characters is said under the field, never sent.
const BASE = '/help/documentation';
const KINDS = ['ROLE', 'MODULE', 'GUIDE', 'QUICKREF', 'EXERCISES'];
const STATUSES = ['DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED', 'STALE'];
const TONE = { DRAFT: 'DRAFT', SUBMITTED: 'SUBMITTED', APPROVED: 'APPROVED', REJECTED: 'REJECTED', STALE: 'AT_RISK', READY: 'SUBMITTED', GENERATING: 'SUBMITTED', QUEUED: 'SUBMITTED', FAILED: 'REJECTED', SUPERSEDED: 'CANCELLED' };
const DRIFT_TONE = { SAME: 'APPROVED', CHANGED: 'AT_RISK', NEW: 'SUBMITTED' };
const SORTS = ['kind', 'title', 'status', 'owner', 'pages:desc'];
const whyOf = (e) => e?.message ?? String(e);

export function DocumentationLibrary() {
  const t = useT('tst');
  const { number, dateTime } = useFormat();
  const search = useSearch();
  const cache = useQueryClient();
  usePageTitle(t('dl.title'));
  const tab = search.get('tab') === 'drift' ? 'drift' : 'manuals';
  const params = { kind: search.get('kind') ?? '', language: search.get('language') ?? '', status: search.get('status') ?? '', q: search.get('q') ?? '', sort: search.get('sort') ?? '', page: search.get('page') ?? '', pageSize: search.get('pageSize') ?? '' };
  const [picked, setPicked] = useState([]);
  const [comment, setComment] = useState('');
  const [error, setError] = useState(null);
  const [outcome, setOutcome] = useState(null);
  const q = useQuery({ queryKey: ['tst', 'manuals', params], queryFn: () => read(`/tst/manuals${qs(params)}`), retry: false, placeholderData: (p) => p, refetchInterval: (query) => (query.state.data?.running && ['QUEUED', 'GENERATING'].includes(query.state.data.running.status) ? 3000 : false) });
  const refresh = () => { setPicked([]); cache.invalidateQueries({ queryKey: ['tst', 'manuals'] }); };
  const x = useExport();
  const gen = useMutation({ mutationFn: () => post('/tst/manuals/packages', {}), onSuccess: refresh });
  const submit = useMutation({ mutationFn: () => post('/tst/manuals/submissions', { reason: t('dl.submitReason') }), onSuccess: refresh });
  const decide = useMutation({ mutationFn: ({ action }) => post('/tst/manuals/decisions', { ids: picked, action, ...(comment.trim() ? { comment: comment.trim() } : {}) }),
    onSuccess: (r, { action, titles }) => {
      const missed = r.results.filter((y) => !y.ok);
      setOutcome({ ok: missed.length === 0, text: [t(action === 'approve' ? 'dl.n.approved' : 'dl.n.rejected', { n: n(r.decided) }), missed.length ? t('dl.n.notDecided', { n: n(missed.length), list: missed.map((y) => `${titles[y.id] ?? y.id}: ${y.error}`).join('; ') }) : ''].filter(Boolean).join(' ') });
      setComment(''); setError(null); refresh();
    },
    onError: (e) => setError({ form: t('dl.n.decideFailed', { why: whyOf(e) }), fields: {}, status: e.status ?? null }) });
  const n = (v) => number(String(v ?? 0), { decimals: 0 });
  const set = (patch) => go(BASE, { ...params, tab: tab === 'drift' ? 'drift' : '', ...patch, page: patch.page ?? '' });

  if (q.error?.status === 403) return <NoPermission what={t('dl.title')} permission="hd.ticket.raise" />;
  if (q.isPending) return <section><PageHeader title={t('dl.title')} /><Skeleton label={t('dl.title')} rows={8} /></section>;
  if (q.error) return <section><PageHeader title={t('dl.title')} /><ErrorState error={q.error} onRetry={q.refetch} /></section>;
  const d = q.data; const P = d.package; const busy = d.running && ['QUEUED', 'GENERATING'].includes(d.running.status);
  const awaiting = d.rows.filter((m) => m.awaitingMe).map((m) => m.id);
  const titles = Object.fromEntries(d.rows.map((m) => [m.id, m.title]));
  const toggle = (id) => setPicked((y) => (y.includes(id) ? y.filter((z) => z !== id) : [...y, id]));
  const filters = [params.kind && t(`dl.k.${params.kind}`), params.language && (params.language === 'hi' ? 'हिन्दी' : t('documentationLibrary.english')), params.status && t(`dl.st.${params.status}`), params.q && `"${params.q}"`].filter(Boolean);
  const scope = filters.length ? ` · ${filters.join(' · ')}` : '';
  const file = (m, f) => x.get(() => download(`/tst/manuals/${m.id}/download`, { format: f }, `${m.code.replace(/\./g, '-')}-v${m.versionNo}.${f}`), t('dl.x.file', { title: m.title, f: f.toUpperCase() }));
  // the list's file holds the manuals of this list that the person can read: the same kind, language, status and search, every page of it
  const menu = [...['xlsx', 'csv', 'pdf'].map((f) => ({ label: t('exportAs', { f: f.toUpperCase() }), testid: `dl-export-${f}`, disabled: x.busy,
    onClick: () => x.get(() => download('/tst/manuals/export', { kind: params.kind, language: params.language, status: params.status, q: params.q, format: f }, `documentation-library.${f}`), t('dl.x.saved', { f: f.toUpperCase(), n: n(d.total), filters: scope })) })),
  ...(d.can.package ? [{ label: t('dl.zip'), testid: 'dl-zip', disabled: x.busy, onClick: () => x.get(() => download(`/tst/manuals/packages/${P.id}/download`, {}, `${P.packageNo}.zip`), t('dl.x.zip', { no: P.packageNo })) }] : [])];
  const actions = d.can.generate ? <button type="button" className="btn btn-primary" onClick={() => { setOutcome(null); gen.mutate(); }} disabled={gen.isPending || busy} data-testid="dl-generate">{busy ? t('dl.generating', { pct: d.running.progress }) : t('dl.generate')}</button> : null;
  const decideNow = (action) => {
    setOutcome(null);
    if (!check(setError, { 'dl-pickset': picked.length ? null : t('dl.v.pick'), 'dl-comment': action === 'reject' && comment.trim().length < 5 ? t('dl.v.comment') : null }, (k) => t('pa.v.summary', { n: k }))) return;
    setError(null); decide.mutate({ action, titles });
  };
  const failed = gen.error ?? submit.error;
  return <section aria-labelledby="dl-h" className="tst-cls" data-testid="tst-docs" data-tab={tab}>
    <PageHeader id="dl-h" title={t('dl.title')} subtitle={t('dl.subtitle')} actions={actions} menu={menu}
      status={P ? <StatusBadge status={TONE[P.status]} label={t('dl.packageOf', { no: P.packageNo, build: P.buildId, status: t(`dl.pk.${P.status}`) })} variant="solid" /> : null} />
    {P && <p className="muted small" data-testid="dl-asof">{t('dl.scope', { no: P.packageNo, build: P.buildId, at: dateTime(P.finishedAt ?? P.createdAt), who: P.requestedBy ?? '—' })}</p>}
    {failed && <p role="alert" className="field-error" data-testid="dl-error">{t(gen.error ? 'dl.n.genFailed' : 'dl.n.submitFailed', { why: whyOf(failed) })}</p>}
    {d.running?.status === 'FAILED' && <p role="alert" className="small" data-testid="dl-failed">{t('dl.failed', { no: d.running.packageNo, error: d.running.error ?? '' })}</p>}
    {gen.data && !busy && P?.id !== gen.data.id && d.running?.id !== gen.data.id && <p role="status" className="muted small" data-testid="dl-queued">{t('dl.n.queued', { no: gen.data.packageNo })}</p>}
    {busy && <p role="status" className="muted small" data-testid="dl-progress">{t('dl.progress', { no: d.running.packageNo, pct: d.running.progress ?? 0 })}</p>}
    {outcome && <p role={outcome.ok ? 'status' : 'alert'} className={outcome.ok ? 'muted small' : 'field-error'} data-testid="dl-decided">{outcome.text}</p>}
    {submit.data && <p role="status" className="small" data-testid="dl-submitted">{t('dl.submitted', { n: n(submit.data.submitted) })}</p>}
    {x.busy && <p className="muted small" role="status" data-testid="dl-exporting">{t('im.x.saving')}</p>}
    <ExportOutcome x={x} testid="dl-export-outcome" />
    {d.can.viewAll && <PillTabs label={t('dl.title')} tabs={[['manuals', t('dl.tabManuals')], ['drift', t('dl.tabDrift')]]} value={tab} onChange={(k) => go(BASE, { tab: k === 'drift' ? 'drift' : '' })} testid="dl-tabs" />}
    {tab === 'drift' && d.can.viewAll ? <Drift t={t} d={d} n={n} dateTime={dateTime} refresh={refresh} /> : <>
      {/* the package-wide counts only for those who read every manual; others see the manuals of their roles and modules */}
      {!P ? <EmptyState title={t('dl.noPackage')} message={d.can.generate ? t('dl.noPackageWriter') : t('dl.noPackageBody')} /> : <Card title={t('dl.manuals')} subtitle={d.can.viewAll ? t('dl.counts', { total: n(d.counts.total), approved: n(d.counts.byStatus.APPROVED), stale: n(d.counts.byStatus.STALE) }) : t('dl.yourScope')} testid="dl-list">
        <SearchField id="dl-q" label={t('dl.search')} hint={t('dl.searchHint')} value={params.q} onSearch={(v) => set({ q: v })} t={t} testid="dl-search" />
        <ParamPanel label={t('params')} done={t('done')} count={[params.kind, params.language, params.status].filter(Boolean).length} testid="dl-params">
          <Field name="dl-kind" label={t('dl.kind')}><select name="dl-kind" value={params.kind} onChange={(e) => set({ kind: e.target.value })} data-testid="dl-f-kind"><option value="">{t('all')}</option>{KINDS.map((k) => <option key={k} value={k}>{t(`dl.k.${k}`)}</option>)}</select></Field>
          <Field name="dl-lang" label={t('dl.language')}><select name="dl-lang" value={params.language} onChange={(e) => set({ language: e.target.value })} data-testid="dl-f-lang"><option value="">{t('all')}</option><option value="en">{t('documentationLibrary.english')}</option><option value="hi">हिन्दी</option></select></Field>
          <Field name="dl-status" label={t('status')}><select name="dl-status" value={params.status} onChange={(e) => set({ status: e.target.value })} data-testid="dl-f-status"><option value="">{t('all')}</option>{STATUSES.map((k) => <option key={k} value={k}>{t(`dl.st.${k}`)}</option>)}</select></Field>
          <Field name="dl-sort" label={t('dl.sort')}><select name="dl-sort" value={params.sort} onChange={(e) => set({ sort: e.target.value })} data-testid="dl-f-sort">{SORTS.map((k) => <option key={k} value={k === 'kind' ? '' : k}>{t(`dl.sortBy.${k.replace(':desc', '')}`)}</option>)}</select></Field>
          <Field name="dl-size" label={t('dl.pageSize')}><select name="dl-size" value={params.pageSize || '25'} onChange={(e) => set({ pageSize: e.target.value === '25' ? '' : e.target.value })} data-testid="dl-f-size">{['25', '50', '100'].map((k) => <option key={k} value={k}>{k}</option>)}</select></Field>
        </ParamPanel>
        <div className="actions-row" data-testid="dl-filter-summary"><p className="muted small" role="status">{t('dl.showing', { n: n(d.total), filters: scope })}</p>
          {filters.length > 0 && <button type="button" className="btn" onClick={() => set({ kind: '', language: '', status: '', q: '' })} data-testid="dl-clear">{t('clear')}</button>}</div>
        <p className="muted small" data-testid="dl-export-scope">{t('dl.x.scope')}</p>
        {(awaiting.length > 0 || (d.can.generate && d.counts.byStatus.DRAFT + d.counts.byStatus.REJECTED > 0)) && <div data-testid="dl-bulk">
          {d.can.generate && d.counts.byStatus.DRAFT + d.counts.byStatus.REJECTED > 0 && <div className="actions-row"><button type="button" className="btn" onClick={() => submit.mutate()} disabled={submit.isPending} data-testid="dl-submit">{submit.isPending ? t('running') : t('dl.submit', { n: n(d.counts.byStatus.DRAFT + d.counts.byStatus.REJECTED) })}</button></div>}
          {awaiting.length > 0 && <form className="form-grid" onSubmit={(e) => e.preventDefault()} noValidate aria-label={t('dl.decideH')} data-testid="dl-decide-form">
            <FormErrors error={error} labels={{ 'dl-comment': t('dl.comment'), 'dl-pickset': t('dl.pick') }} testid="dl-decide-errors" />
            <p className="small" id="dl-pickset" tabIndex={-1} data-testid="dl-picked">{t('dl.pickedOf', { n: n(picked.length), of: n(awaiting.length) })}</p>
            <div className="actions-row"><button type="button" className="btn" onClick={() => setPicked(picked.length === awaiting.length ? [] : awaiting)} data-testid="dl-pick-all">{picked.length === awaiting.length ? t('dl.pickNone') : t('dl.pickAll', { n: n(awaiting.length) })}</button></div>
            <Field name="dl-comment" label={t('dl.comment')} hint={t('dl.commentHint')} error={error}><input id="dl-comment" name="dl-comment" value={comment} onChange={(e) => setComment(e.target.value)} maxLength={500} data-testid="dl-comment" /></Field>
            <div className="actions-row">
              <button type="button" className="btn btn-primary" disabled={decide.isPending} onClick={() => decideNow('approve')} data-testid="dl-approve">{t('dl.approveN', { n: n(picked.length) })}</button>
              <button type="button" className="btn" disabled={decide.isPending} onClick={() => decideNow('reject')} data-testid="dl-reject">{t('dl.rejectN', { n: n(picked.length) })}</button>
            </div>
          </form>}
        </div>}
        {!d.rows.length ? <EmptyState compact title={t('dl.none')} message={filters.length ? t('dl.noneBody') : t('dl.noneMine')} /> : <>
          <div className="table-scroll" role="region" aria-label={t('dl.manuals')} tabIndex={0}><table className="data-table" data-testid="dl-table">
            <thead><tr>{awaiting.length > 0 && <th><span className="sr-only">{t('dl.pick')}</span></th>}<th>{t('dl.manual')}</th><th>{t('dl.kind')}</th><th>{t('dl.owner')}</th><th className="num">{t('dl.pages')}</th><th>{t('status')}</th><th>{t('dl.files')}</th></tr></thead>
            <tbody>{d.rows.map((m) => <tr key={m.id} data-testid="dl-row" data-code={m.code} data-status={m.status}>
              {awaiting.length > 0 && <td data-label={t('dl.pick')}>{m.awaitingMe ? <label className="tst-pick"><input type="checkbox" checked={picked.includes(m.id)} onChange={() => toggle(m.id)} aria-label={t('dl.pickOne', { title: m.title })} data-testid={`dl-pick-${m.code}`} /></label> : null}</td>}
              <td data-label={t('dl.manual')}><strong>{m.title}</strong> <span className="muted small">{m.language === 'hi' ? 'हिन्दी' : t('documentationLibrary.english')} · v{m.versionNo}</span>{m.staleReason && m.status === 'STALE' ? <><br /><span className="small">{m.staleReason}</span></> : null}{m.remarks ? <><br /><span className="muted small">{m.remarks}</span></> : null}</td>
              <td data-label={t('dl.kind')}>{t(`dl.k.${m.kind}`)}</td>
              <td data-label={t('dl.owner')}>{m.owner}{m.approvedBy ? <span className="muted small"> · {t('dl.approvedBy', { who: m.approvedBy, at: dateTime(m.approvedAt) })}</span> : null}</td>
              <td data-label={t('dl.pages')} className="num">{n(m.pages)}</td>
              <td data-label={t('status')}><StatusBadge status={TONE[m.status]} label={t(`dl.st.${m.status}`)} size="sm" />{m.awaitingMe ? <span className="small"> · {t('dl.yours')}</span> : null}</td>
              <td data-label={t('dl.files')}><span className="actions-row"><button type="button" className="btn btn-small" onClick={() => file(m, 'pdf')} disabled={x.busy} data-testid={`dl-pdf-${m.code}`} aria-label={t('dl.pdfOf', { title: m.title })}>{t('documentationLibrary.pdf')}</button><button type="button" className="btn btn-small" onClick={() => file(m, 'docx')} disabled={x.busy} data-testid={`dl-docx-${m.code}`} aria-label={t('dl.docxOf', { title: m.title })}>{t('documentationLibrary.docx')}</button></span></td>
            </tr>)}</tbody>
            <tfoot className="sticky-total"><tr><th scope="row" colSpan={awaiting.length > 0 ? 4 : 3}>{d.total > d.rows.length ? t('dl.totalShown', { shown: n(d.rows.length), n: n(d.total) }) : t('dl.total', { n: n(d.total) })}</th><td className="num" data-label={t('dl.pagesShownH')}>{n(d.rows.reduce((a, m) => a + m.pages, 0))}</td><td colSpan={2} /></tr></tfoot>
          </table></div>
          <Pager page={d.page} pageSize={d.pageSize} total={d.total} onPage={(p) => set({ page: p })} t={t} testid="dl-pager" />
        </>}
      </Card>}
    </>}
  </section>;
}

function Drift({ t, d, n, dateTime, refresh }) {
  const C = d.capture; const [only, setOnly] = useState('CHANGED');
  const s = useQuery({ queryKey: ['tst', 'manuals', 'capture', C?.id, only], queryFn: () => read(`/tst/manuals/captures/${C.id}${qs({ drift: only })}`), enabled: Boolean(C), retry: false });
  const accept = useMutation({ mutationFn: () => post(`/tst/manuals/captures/${C.id}/accept`), onSuccess: refresh });
  const compare = useMutation({ mutationFn: () => post(`/tst/manuals/captures/${C.id}/compare`), onSuccess: () => { refresh(); s.refetch(); } });
  if (!C) return <EmptyState title={t('dl.noCapture')} message={t('dl.noCaptureBody')} />;
  return <Card title={t('dl.capture', { no: C.captureNo, build: C.buildId })} subtitle={C.baselineId ? t('dl.against', { no: d.baseline?.captureNo ?? C.baselineId }) : t('dl.firstCapture')} testid="dl-drift">
    <dl className="kv" data-testid="dl-drift-counts">
      <div><dt>{t('dl.screens')}</dt><dd>{n(C.screens)}</dd></div><div><dt>{t('dl.dr.CHANGED')}</dt><dd data-testid="dl-changed">{n(C.changed)}</dd></div>
      <div><dt>{t('dl.dr.NEW')}</dt><dd>{n(C.added)}</dd></div><div><dt>{t('dl.removed')}</dt><dd>{n(C.removed)}</dd></div>
      <div><dt>{t('status')}</dt><dd><StatusBadge status={C.status === 'ACCEPTED' ? 'APPROVED' : 'SUBMITTED'} label={t(`dl.cap.${C.status}`)} size="sm" /></dd></div>
      {C.comparedAt && <div><dt>{t('dl.compared')}</dt><dd>{dateTime(C.comparedAt)}</dd></div>}
    </dl>
    {(accept.error || compare.error) && <p role="alert" className="field-error" data-testid="dl-drift-error">{t('dl.n.driftFailed', { why: whyOf(accept.error ?? compare.error) })}</p>}
    {d.can.generate && <div className="actions-row">
      {C.status === 'OPEN' && <button type="button" className="btn btn-primary" onClick={() => compare.mutate()} disabled={compare.isPending} data-testid="dl-compare">{t('dl.compare')}</button>}
      {C.status === 'COMPARED' && <button type="button" className="btn btn-primary" onClick={() => accept.mutate()} disabled={accept.isPending} data-testid="dl-accept">{t('dl.accept')}</button>}
    </div>}
    <PillTabs label={t('dl.tabDrift')} tabs={['CHANGED', 'NEW', 'SAME'].map((k) => [k, t(`dl.dr.${k}`)])} value={only} onChange={setOnly} testid="dl-drift-tabs" />
    {s.isPending ? <Skeleton label={t('dl.tabDrift')} rows={4} /> : s.error ? <ErrorState error={s.error} onRetry={s.refetch} /> : !s.data.screens.length ? <EmptyState compact title={t('dl.noDrift')} message={t('dl.noDriftBody')} /> : <ul className="lp-list" data-testid="dl-drift-list">{s.data.screens.map((y) => <li key={y.id} data-testid="dl-screen" data-drift={y.drift}>
      <StatusBadge status={DRIFT_TONE[y.drift]} label={t(`dl.dr.${y.drift}`)} size="sm" /> <strong>{y.title ?? y.route}</strong> <span className="muted small">{y.route} · {y.viewport === 'MOBILE' ? t('dl.phone') : t('dl.desktop')}</span>
      {y.diff && <ul className="small">{Object.entries(y.diff).map(([k, v]) => <li key={k}>{k === 'title' ? t('dl.titleChanged', { from: v.from, to: v.to }) : t('dl.itemChange', { what: t(`dl.part.${k}`), added: v.added.join(', ') || '—', removed: v.removed.join(', ') || '—' })}</li>)}</ul>}
    </li>)}</ul>}
    {C.removedRoutes?.length > 0 && <p className="small" data-testid="dl-removed">{t('dl.removedList', { list: C.removedRoutes.map((r) => r.route).join(', ') })}</p>}
  </Card>;
}
