import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Chart from '../../platform/charts/Chart.jsx';
import { Card, CardGrid } from '../../platform/design/Card.jsx';
import { KpiRow, KpiTile } from '../../platform/design/Kpi.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { useFormat, useT } from '../../platform/i18n/index.js';
import { useSession } from '../core/api/index.js';
import { Field, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSearch } from '../eng/common.js';
import { ExportOutcome, FormErrors, check, useExport } from '../ai/aiParts.jsx';
import { COLOUR, Pager, ParamPanel, PillTabs, download, go, post, qs, read, useNarrow } from './common.jsx';

// Part 30.10: Go-Live Readiness (board) with the UAT status, the cut-over runbook, the go/no-go decision and the hypercare daily report.
// The board has a column per state of a criterion (open, not met, met, waived); on a phone one column at a time with pills to switch, and a
// criterion is moved through its menu, not by dragging. Every figure comes from the API; the automatic criteria are evaluated from the records
// of the earlier parts, the manual ones confirmed by their owners with evidence.
// P756 (CLS): the page says its scope and when it was evaluated; an export says what it holds, then its outcome; each form is checked on
// press with a linked summary and keeps what was typed; an action is offered only to the role the server lets do it (the owner of a
// criterion or a step, or the programme manager), and a refusal of the decision asks for its reason.
const BASE = '/admin/go-live';
const COLUMNS = ['OPEN', 'NOT_MET', 'MET', 'WAIVED'];
const TONE = { OPEN: 'DRAFT', NOT_MET: 'REJECTED', MET: 'APPROVED', WAIVED: 'CANCELLED', NOT_RUN: 'DRAFT', PASS: 'APPROVED', FAIL: 'REJECTED', BLOCKED: 'AT_RISK', TRIAGED: 'SUBMITTED', FIXED: 'AT_RISK', CLOSED: 'APPROVED', DEFERRED: 'CANCELLED', SUBMITTED: 'SUBMITTED', SIGNED: 'APPROVED', REJECTED: 'REJECTED', SUPERSEDED: 'CANCELLED', PLANNED: 'DRAFT', RUNNING: 'SUBMITTED', COMPLETED: 'APPROVED', FAILED: 'REJECTED', ROLLED_BACK: 'AT_RISK', PENDING: 'DRAFT', DONE: 'APPROVED', SKIPPED: 'CANCELLED', APPROVED: 'APPROVED', RETURNED: 'AT_RISK', ACTIVE: 'SUBMITTED', HANDOVER_REQUESTED: 'SUBMITTED', HANDED_OVER: 'APPROVED', DRAFT: 'DRAFT', PUBLISHED: 'APPROVED' };
const TABS = ['readiness', 'uat', 'cutover', 'decision', 'hypercare'];
const whyOf = (e) => e?.message ?? String(e);
const fieldsOf = (e, map) => Object.fromEntries(Object.entries(map).filter(([k]) => e?.fields?.[k]).map(([k, f]) => [f, e.fields[k]]));
const newKey = () => globalThis.crypto.randomUUID();
/**
 * The draft key of a form that creates a record: a send retried after a lost answer goes again with the same key and the same body (the
 * server answers it once), and a form changed since its last send gets a new key. `send(build)` keeps the body `build()` made until `reset()`.
 */
function useDraft() {
  const [last, setLast] = useState(null);
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  return {
    send: (build, compare = (b) => b) => { const body = build(); const kept = last && same(compare(last.body), compare(body)) ? last : { key: newKey(), body }; setLast(kept); return kept; },
    reset: () => setLast(null),
  };
}

export function GoLive() {
  const t = useT('tst');
  const { number, dateTime } = useFormat();
  const search = useSearch();
  const cache = useQueryClient();
  const session = useSession();
  usePageTitle(t('gl.title'));
  const tab = TABS.includes(search.get('tab')) ? search.get('tab') : 'readiness';
  const params = { module: search.get('module') ?? '', status: search.get('status') ?? '', mine: search.get('mine') ?? '', page: search.get('page') ?? '' };
  const q = useQuery({ queryKey: ['tst', 'golive', params], queryFn: () => read(`/tst/golive${qs(params)}`), retry: false, placeholderData: (p) => p });
  const refresh = () => cache.invalidateQueries({ queryKey: ['tst', 'golive'] });
  const [notice, setNotice] = useState(null);
  const evaluate = useMutation({ mutationFn: () => post('/tst/golive/evaluate'), onSuccess: (c) => { setNotice(t('gl.n.evaluated', { met: number(String(c.items.filter((i) => i.status === 'MET').length), { decimals: 0 }), all: number(String(c.items.length), { decimals: 0 }), open: number(String(c.mandatoryOpen.length), { decimals: 0 }) })); refresh(); } });
  const x = useExport();
  const n = (v) => (v == null ? '—' : number(String(v), { decimals: 0 }));
  if (q.error?.status === 403) return <NoPermission what={t('gl.title')} permission="golive.view" />;
  if (q.isPending) return <section><PageHeader title={t('gl.title')} /><Skeleton label={t('gl.title')} rows={8} /></section>;
  if (q.error) return <section><PageHeader title={t('gl.title')} /><ErrorState error={q.error} onRetry={q.refetch} /></section>;
  const d = q.data; const C = d.checklist;
  const roles = session.data?.roles ?? [];
  const met = C.items.filter((i) => i.status === 'MET').length; const mandatory = C.items.filter((i) => i.mandatory).length;
  const kind = { readiness: 'checklist', uat: 'uat', hypercare: 'hypercare' }[tab] ?? 'checklist';
  const rows = { checklist: C.items.length, uat: d.uat.modules.length, hypercare: d.hypercare?.days.length ?? 0 }[kind];
  const what = t(`gl.x.${kind}`, { n: n(rows) });
  const menu = d.can.export ? ['xlsx', 'csv', 'pdf'].map((f) => ({ label: t('exportAs', { f: f.toUpperCase() }), testid: `gl-export-${f}`, onClick: () => x.get(() => download('/tst/golive/export', { kind, format: f }, `go-live-${kind}.${f}`), t('gl.x.saved', { what, f: f.toUpperCase() })) })) : [];
  const actions = <button type="button" className="btn btn-primary" onClick={() => { setNotice(null); evaluate.mutate(); }} disabled={evaluate.isPending} data-testid="gl-evaluate">{evaluate.isPending ? t('running') : t('gl.evaluate')}</button>;
  const signed = d.uat.modules.filter((m) => m.signoff?.status === 'SIGNED').length;
  const R = d.cutover.current;
  return <section aria-labelledby="gl-h" className="tst-cls" data-testid="tst-golive" data-tab={tab} data-ready={C.ready ? 'yes' : 'no'}>
    <PageHeader id="gl-h" title={t('gl.title')} subtitle={t('gl.subtitle')} actions={actions} menu={menu}
      status={<StatusBadge status={C.ready ? 'APPROVED' : 'REJECTED'} label={C.ready ? t('gl.ready') : t('gl.notReady', { n: n(C.mandatoryOpen.length) })} variant="solid" />} />
    <p className="muted small" data-testid="gl-asof">{t('gl.scope', { met: n(met), all: n(C.items.length), open: n(C.mandatoryOpen.length), at: dateTime(new Date(q.dataUpdatedAt).toISOString()) })}</p>
    {d.can.export && <p className="muted small" data-testid="gl-export-scope">{t('gl.x.scope', { what })}</p>}
    {evaluate.error && <p role="alert" className="field-error" data-testid="gl-evaluate-error">{t('gl.n.evaluateFailed', { why: whyOf(evaluate.error) })}</p>}
    {notice && <p role="status" className="muted small" data-testid="gl-notice">{notice}</p>}
    {x.busy && <p className="muted small" role="status" data-testid="gl-exporting">{t('im.x.saving')}</p>}
    <ExportOutcome x={x} testid="gl-export-outcome" />
    <KpiRow testid="gl-tiles" label={t('gl.title')}>
      <KpiTile testid="gl-k-criteria" label={t('gl.kCriteria')} kind="quality" value={`${n(met)} / ${n(C.items.length)}`} tone={C.ready ? 'success' : 'error'} to={`${BASE}?tab=readiness`}>{t('gl.kMandatory', { open: n(C.mandatoryOpen.length), all: n(mandatory) })}</KpiTile>
      <KpiTile testid="gl-k-uat" label={t('gl.kUat')} kind="quality" value={d.uat.modules.length ? `${n(signed)} / ${n(d.uat.modules.length)}` : t('gl.notGenerated')} tone={!d.uat.modules.length ? 'neutral' : signed === d.uat.modules.length ? 'success' : 'warning'} to={`${BASE}?tab=uat`}>{t('gl.kDefects', { s1: n(d.uat.openBySeverity.S1), s2: n(d.uat.openBySeverity.S2) })}</KpiTile>
      <KpiTile testid="gl-k-cutover" label={t('gl.kCutover')} kind="count" value={R ? t(`gl.st.${R.status}`) : t('gl.noRunShort')} tone={!R ? 'neutral' : R.withinWindow ? 'success' : 'warning'} to={`${BASE}?tab=cutover`}>{R ? `${R.runNo} · ${t(`gl.kind.${R.kind}`)} · ${(R.elapsedMinutes != null ? t('gl.window', { m: R.windowMinutes, e: R.elapsedMinutes }) : t('gl.windowOnly', { m: R.windowMinutes }))}` : t('gl.noRun')}</KpiTile>
      <KpiTile testid="gl-k-hypercare" label={t('gl.kHypercare')} kind="count" value={d.hypercare ? t(`gl.st.${d.hypercare.status}`) : t('gl.notStarted')} tone="neutral" to={`${BASE}?tab=hypercare`}>{d.hypercare ? `${d.hypercare.startDate} → ${d.hypercare.endDate}` : t('gl.noHypercare')}</KpiTile>
    </KpiRow>
    <PillTabs label={t('gl.title')} tabs={TABS.map((k) => [k, t(`gl.tab.${k}`)])} value={tab} onChange={(k) => go(BASE, { tab: k === 'readiness' ? '' : k, module: '', status: '', mine: '', page: '' })} testid="gl-tabs" prefix="gl" />
    <div id="gl-panel" role="tabpanel" aria-labelledby={`gl-tab-${tab}`}>
      {tab === 'readiness' && <Board t={t} d={d} roles={roles} refresh={refresh} />}
      {tab === 'uat' && <Uat t={t} d={d} params={params} n={n} refresh={refresh} />}
      {tab === 'cutover' && <Cutover t={t} d={d} roles={roles} refresh={refresh} />}
      {tab === 'decision' && <Decision t={t} d={d} refresh={refresh} />}
      {tab === 'hypercare' && <Hypercare t={t} d={d} n={n} refresh={refresh} />}
    </div>
  </section>;
}

/** The readiness board. A manual criterion is moved by its owner role or the programme manager; Met needs its evidence, Waived its reason. */
function Board({ t, d, roles, refresh }) {
  const { dateTime } = useFormat();
  const narrow = useNarrow();
  const [col, setCol] = useState('NOT_MET');
  const [edit, setEdit] = useState(null); const [v, setV] = useState({ evidence: '', note: '' });
  const [error, setError] = useState(null); const [notice, setNotice] = useState(null);
  const set = useMutation({ mutationFn: ([id, body]) => post(`/tst/golive/checklist/${id}`, body),
    onSuccess: (r) => { setEdit(null); setV({ evidence: '', note: '' }); setError(null); setNotice(t('gl.n.moved', { c: r.title, s: t(`gl.st.${r.status}`) })); refresh(); },
    onError: (e, [id]) => setError({ id, form: e.status === 409 ? t('gl.n.changed') : t('gl.n.saveFailed', { why: whyOf(e) }), fields: fieldsOf(e, { evidence: `ev-${id}`, note: `nt-${id}` }), status: e.status ?? null }) });
  const items = d.checklist.items;
  const shown = narrow ? [col] : COLUMNS;
  const mayMove = (i) => i.evaluation === 'MANUAL' && (roles.includes(i.ownerRole) || d.can.manage);
  const move = (i, s) => {
    const problems = {
      [`ev-${i.id}`]: s === 'MET' && !i.evidence.length && v.evidence.trim().length < 3 ? t('gl.v.evidence') : v.evidence.trim() && v.evidence.trim().length < 3 ? t('gl.v.evidence') : null,
      [`nt-${i.id}`]: s === 'WAIVED' && v.note.trim().length < 10 ? t('gl.v.waiver') : null,
    };
    if (!check((e) => setError(e && { ...e, id: i.id }), problems, (k) => t('pa.v.summary', { n: k }))) return;
    setError(null); setNotice(null);
    set.mutate([i.id, { status: s, evidence: v.evidence.trim() ? [v.evidence.trim()] : [], ...(v.note.trim() ? { note: v.note.trim() } : {}), version: i.version }]);
  };
  return <>
    {narrow && <PillTabs label={t('gl.columns')} tabs={COLUMNS.map((c) => [c, `${t(`gl.st.${c}`)} (${items.filter((i) => i.status === c).length})`])} value={col} onChange={setCol} testid="gl-columns" prefix="glc" />}
    {notice && <p role="status" className="muted small" data-testid="gl-board-notice">{notice}</p>}
    <div className="board" id="glc-panel" {...(narrow ? { role: 'tabpanel', 'aria-labelledby': `glc-tab-${col}` } : {})} data-testid="gl-board" style={{ display: 'grid', gap: 'var(--erp-space-3, 12px)', gridTemplateColumns: narrow ? '1fr' : 'repeat(4, minmax(0, 1fr))' }}>
      {shown.map((c) => <div key={c} data-testid="gl-column" data-status={c}>
        <h2 className="small">{t(`gl.st.${c}`)} · {items.filter((i) => i.status === c).length}</h2>
        {/* PACK-14: only the items are in the list (a heading inside a list, or an empty list, is not allowed: axe aria-required-children) */}
        {items.some((i) => i.status === c) && <div role="list" aria-label={t(`gl.st.${c}`)}>{items.filter((i) => i.status === c).map((i) => <Card key={i.id} title={i.title} level={3} testid="gl-item" role="listitem">
          <div data-criterion={i.criterion} data-testid={`gl-item-${i.criterion}`}>
            <StatusBadge status={TONE[i.status]} label={t(`gl.st.${i.status}`)} size="sm" /> <span className="small muted">{t(`gl.cat.${i.category}`)} · {i.mandatory ? t('gl.mandatory') : t('gl.optional')} · {i.ownerRole}{i.evaluation === 'AUTO' ? ` · ${t('gl.auto')}` : ''}</span>
            {i.detail && <p className="small">{i.detail}</p>}
            {i.evidence.length > 0 && <ul className="small">{i.evidence.map((e) => <li key={e}>{e}</li>)}</ul>}
            {i.waiverReason && <p className="small">{t('gl.waived', { why: i.waiverReason })}</p>}
            {i.evaluation === 'MANUAL' && i.checkedBy && i.checkedAt && <p className="small muted" data-testid={`gl-checked-${i.criterion}`}>{t('gl.checkedBy', { who: i.checkedBy, at: dateTime(i.checkedAt) })}</p>}
            {i.evaluation === 'MANUAL' && !mayMove(i) && <p className="small muted" data-testid={`gl-owner-${i.criterion}`}>{t('gl.ownerMoves', { role: i.ownerRole })}</p>}
            {mayMove(i) && <details data-testid={`gl-move-${i.criterion}`} open={edit === i.id} onToggle={(e) => { setEdit(e.currentTarget.open ? i.id : edit === i.id ? null : edit); if (!e.currentTarget.open && error?.id === i.id) setError(null); }}>
              <summary className="btn btn-small">{t('gl.moveOf', { c: i.title })}</summary>
              <form className="form-grid" onSubmit={(e) => e.preventDefault()} noValidate aria-label={t('gl.moveOf', { c: i.title })}>
                {error?.id === i.id && <FormErrors error={error} labels={{ [`ev-${i.id}`]: t('gl.evidence'), [`nt-${i.id}`]: t('gl.note') }} testid={`gl-move-errors-${i.criterion}`} />}
                <Field name={`ev-${i.id}`} label={t('gl.evidence')} hint={i.evidence.length ? t('gl.evidenceKept', { n: i.evidence.length }) : t('gl.evidenceHint')} error={error?.id === i.id ? error : null}><input id={`ev-${i.id}`} name={`ev-${i.id}`} value={v.evidence} onChange={(e) => setV({ ...v, evidence: e.target.value })} maxLength={300} data-testid={`gl-ev-${i.criterion}`} /></Field>
                <Field name={`nt-${i.id}`} label={t('gl.note')} hint={i.mandatory ? t('gl.noteHint') : t('gl.noteWaive')} error={error?.id === i.id ? error : null}><input id={`nt-${i.id}`} name={`nt-${i.id}`} value={v.note} onChange={(e) => setV({ ...v, note: e.target.value })} maxLength={1000} data-testid={`gl-note-${i.criterion}`} /></Field>
                <div className="actions-row">
                  {['MET', 'NOT_MET', ...(i.mandatory ? [] : ['WAIVED'])].filter((s) => s !== i.status).map((s) => <button key={s} type="button" className={`btn btn-small${s === 'MET' ? ' btn-primary' : ''}`} disabled={set.isPending} data-testid={`gl-to-${s}-${i.criterion}`}
                    onClick={() => move(i, s)}>{set.isPending ? t('running') : t('gl.moveTo', { s: t(`gl.st.${s}`) })}</button>)}
                </div>
                {i.mandatory && <p className="small muted">{t('gl.noWaiver')}</p>}
              </form>
            </details>}
          </div>
        </Card>)}</div>}
        {!items.some((i) => i.status === c) && <p className="muted small">{t('gl.emptyColumn')}</p>}
      </div>)}
    </div>
  </>;
}

function Uat({ t, d, params, n, refresh }) {
  const { dateTime } = useFormat();
  const U = d.uat;
  const [run, setRun] = useState(null); const [def, setDef] = useState({ title: '', severity: 'S3' }); const draft = useDraft();
  const [error, setError] = useState(null); const [notice, setNotice] = useState(null);
  const done = (text) => { setError(null); setNotice(text); refresh(); };
  const failed = (e) => { setNotice(null); setError({ form: e.status === 409 ? t('gl.n.locked', { why: whyOf(e) }) : t('gl.n.saveFailed', { why: whyOf(e) }), fields: {}, status: e.status ?? null }); };
  const gen = useMutation({ mutationFn: () => post('/tst/golive/uat/scripts/generate'), onSuccess: (r) => done(t('gl.n.generated', { n: n(r?.added ?? 0), s: n(r?.scenarios ?? 0) })), onError: failed });
  const exec = useMutation({ mutationFn: ([s, result]) => (result === 'FAIL'
    ? (({ key, body }) => post(`/tst/golive/uat/scripts/${s.id}/run`, body, key))(draft.send(() => ({ result, defect: { title: def.title.trim(), severity: def.severity }, version: s.version })))
    : post(`/tst/golive/uat/scripts/${s.id}/run`, { result, version: s.version })),
    onSuccess: (r, [s, result]) => { setRun(null); setDef({ title: '', severity: 'S3' }); draft.reset(); done(r?.defect ? t('gl.n.ranDefect', { s: s.code, r: t(`gl.st.${result}`), no: r.defect.defectNo ?? '' }) : t('gl.n.ran', { s: s.code, r: t(`gl.st.${result}`) })); },
    onError: (e) => { if (run) setError({ form: e.status === 409 ? t('gl.n.locked', { why: whyOf(e) }) : t('gl.n.saveFailed', { why: whyOf(e) }), fields: fieldsOf(e, { defect: `df-${run}` }), status: e.status ?? null, run }); else failed(e); } });
  const sign = useMutation({ mutationFn: (m) => post('/tst/golive/uat/signoffs', { module: m.module, reason: t('gl.signReason') }), onSuccess: (r, m) => done(t('gl.n.signAsked', { m: m.name, owner: m.owner })), onError: failed });
  const act = useMutation({ mutationFn: ([rid]) => post(`/tst/golive/requests/${rid}/act`, { action: 'approve' }), onSuccess: (r, [, m]) => done(t('gl.n.signed', { m: m.name })), onError: failed });
  const tri = useMutation({ mutationFn: ([x, body]) => post(`/tst/golive/uat/defects/${x.id}/triage`, { ...body, version: x.version }), onSuccess: (r, [x]) => done(t('gl.n.triaged', { no: x.defectNo })), onError: failed });
  const chart = { categories: U.modules.map((m) => m.name), series: [
    { name: t('gl.st.PASS'), colour: COLOUR.PASS, values: U.modules.map((m) => m.passed), drill: U.modules.map((m) => `${BASE}?tab=uat&module=${m.module}&status=PASS`) },
    { name: t('gl.failBlocked'), colour: COLOUR.FAIL, values: U.modules.map((m) => m.failed + m.blocked), drill: U.modules.map((m) => `${BASE}?tab=uat&module=${m.module}&status=FAIL`) },
    { name: t('gl.st.NOT_RUN'), colour: COLOUR.OTHER, values: U.modules.map((m) => m.notRun), drill: U.modules.map((m) => `${BASE}?tab=uat&module=${m.module}&status=NOT_RUN`) },
  ] };
  const set = (patch) => go(BASE, { tab: 'uat', ...params, page: '', ...patch });
  const locked = new Set(U.modules.filter((m) => ['SUBMITTED', 'SIGNED'].includes(m.signoff?.status)).map((m) => m.module));
  const filtered = [params.module, params.status, params.mine].some(Boolean);
  const moduleName = U.modules.find((m) => m.module === params.module)?.name ?? params.module;
  const raise = (s) => (e) => {
    e.preventDefault();
    if (!check((x) => setError(x && { ...x, run: s.id }), { [`df-${s.id}`]: def.title.trim().length < 5 ? t('gl.v.defect') : null }, (k) => t('pa.v.summary', { n: k }))) return;
    setError(null); exec.mutate([s, 'FAIL']);
  };
  return <>
    {error && !error.run && <p role="alert" className="field-error" data-testid="gl-uat-error">{error.form}</p>}
    {notice && <p role="status" className="muted small" data-testid="gl-uat-notice">{notice}</p>}
    {!U.modules.length ? <EmptyState title={t('gl.noScripts')} message={d.can.manage ? t('gl.noScriptsBody') : t('gl.noScriptsViewer')} action={d.can.manage ? <button type="button" className="btn btn-primary" onClick={() => gen.mutate()} disabled={gen.isPending} data-testid="gl-generate">{gen.isPending ? t('running') : t('gl.generate')}</button> : null} /> : <>
      <Card title={t('gl.uatByModule')} subtitle={t('gl.uatNote')} testid="gl-uat-chart"><Chart type="stacked" data={chart} title={t('gl.uatByModule')} onDrill={(to) => navigateTo(to)} exportName="uat-status" /></Card>
      <Card title={t('gl.modules')} subtitle={t('gl.modulesNote')} testid="gl-modules">
        <div className="table-scroll" role="region" tabIndex={0} aria-label={t('gl.modules')}><table className="data-table" data-testid="gl-module-table">
          <thead><tr><th>{t('gl.module')}</th><th className="num">{t('gl.passed')}</th><th className="num">{t('gl.openDefects')}</th><th>{t('gl.owner')}</th><th>{t('gl.signoff')}</th></tr></thead>
          <tbody>{U.modules.map((m) => { const rid = d.signoffsAwaitingMe[String(m.signoff?.id)]; return <tr key={m.module} data-testid="gl-module" data-module={m.module} data-signoff={m.signoff?.status ?? 'NONE'}>
            <td data-label={t('gl.module')}>{m.name}</td><td data-label={t('gl.passed')} className="num">{n(m.passed)} / {n(m.total)}</td>
            <td data-label={t('gl.openDefects')} className="num">{n(m.openDefects)}{m.blocking ? <span className="small"> · {t('gl.blocking', { n: n(m.blocking) })}</span> : null}</td><td data-label={t('gl.owner')}>{m.owner}</td>
            <td data-label={t('gl.signoff')}>{m.signoff ? <StatusBadge status={TONE[m.signoff.status]} label={t(`gl.st.${m.signoff.status}`)} size="sm" /> : <span className="muted small">{t('gl.notRequested')}</span>}
              {m.signoff?.signedBy && <span className="small muted"> · {t('gl.signedBy', { who: m.signoff.signedBy, at: m.signoff.signedAt ? dateTime(m.signoff.signedAt) : '—' })}</span>}
              {rid && <> <button type="button" className="btn btn-small btn-primary" onClick={() => act.mutate([rid, m])} disabled={act.isPending} aria-label={t('gl.signOf', { m: m.name })} data-testid={`gl-sign-${m.module}`}>{t('gl.sign')}</button></>}
              {d.can.manage && !m.signoff?.status?.match(/SUBMITTED|SIGNED/) && m.passed === m.total && !m.blocking && <> <button type="button" className="btn btn-small" onClick={() => sign.mutate(m)} disabled={sign.isPending} aria-label={t('gl.requestSignOf', { m: m.name })} data-testid={`gl-request-${m.module}`}>{t('gl.requestSign')}</button></>}</td>
          </tr>; })}</tbody>
          <tfoot className="sticky-total"><tr><th scope="row">{t('gl.modulesTotal', { n: n(U.modules.length) })}</th><td className="num" data-label={t('gl.passed')}>{n(U.modules.reduce((a, m) => a + m.passed, 0))} / {n(U.modules.reduce((a, m) => a + m.total, 0))}</td><td className="num" data-label={t('gl.openDefects')}>{n(U.modules.reduce((a, m) => a + m.openDefects, 0))}</td><td colSpan={2} /></tr></tfoot>
        </table></div>
      </Card>
      <Card title={t('gl.scripts')} testid="gl-scripts">
        <ParamPanel label={t('params')} done={t('done')} count={[params.module, params.status, params.mine].filter(Boolean).length} testid="gl-params">
          <Field name="gl-mod" label={t('gl.module')}><select value={params.module} onChange={(e) => set({ module: e.target.value })} data-testid="gl-f-module"><option value="">{t('all')}</option>{U.modules.map((m) => <option key={m.module} value={m.module}>{m.name}</option>)}</select></Field>
          <Field name="gl-st" label={t('status')}><select value={params.status} onChange={(e) => set({ status: e.target.value })} data-testid="gl-f-status"><option value="">{t('all')}</option>{['NOT_RUN', 'PASS', 'FAIL', 'BLOCKED'].map((s) => <option key={s} value={s}>{t(`gl.st.${s}`)}</option>)}</select></Field>
          <Field name="gl-mine" label={t('gl.mine')}><select value={params.mine} onChange={(e) => set({ mine: e.target.value })} data-testid="gl-f-mine"><option value="">{t('all')}</option><option value="1">{t('gl.myRoles')}</option></select></Field>
        </ParamPanel>
        <p className="muted small" role="status" data-testid="gl-filter-summary">{t('gl.showing', { n: n(U.scripts.total) })}{params.module ? ` · ${moduleName}` : ''}{params.status ? ` · ${t(`gl.st.${params.status}`)}` : ''}{params.mine ? ` · ${t('gl.myRoles')}` : ''}
          {filtered && <> <button type="button" className="btn btn-small" onClick={() => set({ module: '', status: '', mine: '' })} data-testid="gl-clear">{t('clear')}</button></>}</p>
        {!U.scripts.rows.length ? <EmptyState compact title={t('gl.noMatch')} message={t('gl.noMatchBody')} /> : <ul className="lp-list" data-testid="gl-script-list">{U.scripts.rows.map((s) => <li key={s.id} data-testid="gl-script" data-status={s.status}>
          <StatusBadge status={TONE[s.status]} label={t(`gl.st.${s.status}`)} size="sm" /> <strong>{s.title}</strong> <span className="muted small">{s.role} · {s.code}{s.executedBy ? ` · ${t('gl.ranBy', { who: s.executedBy, at: s.executedAt ? dateTime(s.executedAt) : '—' })}` : ''}</span>
          <details><summary className="small">{t('gl.stepsOf', { s: s.code })}</summary><ol className="small">{s.steps.map((x) => <li key={x}>{x}</li>)}</ol><p className="small">{t('gl.expected', { e: s.expected })}</p></details>
          {d.can.execute && locked.has(s.module) && <p className="small muted" data-testid={`gl-locked-${s.id}`}>{t('gl.lockedNote')}</p>}
          {d.can.execute && !locked.has(s.module) && <div className="actions-row">
            <button type="button" className="btn btn-small btn-primary" onClick={() => { setNotice(null); exec.mutate([s, 'PASS']); }} disabled={exec.isPending} aria-label={t('gl.runAs', { r: t('gl.st.PASS'), s: s.code })} data-testid={`gl-pass-${s.id}`}>{t('gl.st.PASS')}</button>
            <button type="button" className="btn btn-small" onClick={() => { setRun(run === s.id ? null : s.id); setError(null); }} aria-expanded={run === s.id} aria-label={t('gl.runAs', { r: t('gl.st.FAIL'), s: s.code })} data-testid={`gl-fail-${s.id}`}>{t('gl.st.FAIL')}</button>
            <button type="button" className="btn btn-small" onClick={() => { setNotice(null); exec.mutate([s, 'BLOCKED']); }} disabled={exec.isPending} aria-label={t('gl.runAs', { r: t('gl.st.BLOCKED'), s: s.code })} data-testid={`gl-blocked-${s.id}`}>{t('gl.st.BLOCKED')}</button>
          </div>}
          {run === s.id && <form className="form-grid" onSubmit={raise(s)} noValidate aria-label={t('gl.raiseOf', { s: s.code })} data-testid="gl-defect-form">
            {error?.run === s.id && <FormErrors error={error} labels={{ [`df-${s.id}`]: t('gl.defectTitle') }} testid="gl-defect-errors" />}
            <Field name={`df-${s.id}`} label={t('gl.defectTitle')} hint={t('gl.defectHint')} error={error?.run === s.id ? error : null}><input id={`df-${s.id}`} name={`df-${s.id}`} value={def.title} onChange={(e) => setDef({ ...def, title: e.target.value })} maxLength={300} data-testid="gl-defect-title" /></Field>
            <Field name={`ds-${s.id}`} label={t('gl.severity')} hint={t('gl.severityHint')}><select value={def.severity} onChange={(e) => setDef({ ...def, severity: e.target.value })} data-testid="gl-defect-sev">{['S1', 'S2', 'S3', 'S4'].map((x) => <option key={x} value={x}>{x}</option>)}</select></Field>
            <div className="actions-row"><button type="submit" className="btn btn-primary" disabled={exec.isPending} data-testid="gl-defect-save">{exec.isPending ? t('running') : t('gl.raise')}</button><button type="button" className="btn" onClick={() => { setRun(null); setError(null); }}>{t('cancel')}</button></div>
          </form>}
        </li>)}</ul>}
        <Pager page={U.scripts.page} pageSize={U.scripts.pageSize} total={U.scripts.total} onPage={(p) => set({ page: p })} t={t} testid="gl-pager" />
      </Card>
      <Card title={t('gl.defects')} subtitle={t('gl.defectsNote')} testid="gl-defects">
        {!U.defects.length ? <EmptyState compact title={t('gl.noDefects')} message={t('gl.noDefectsBody')} /> : <div className="table-scroll" role="region" tabIndex={0} aria-label={t('gl.defects')}><table className="data-table" data-testid="gl-defect-table">
          <thead><tr><th>{t('gl.defect')}</th><th>{t('gl.severity')}</th><th>{t('status')}</th><th>{t('gl.triage')}</th></tr></thead>
          <tbody>{U.defects.map((x) => <tr key={x.id} data-testid="gl-defect" data-status={x.status} data-severity={x.severity}>
            <td data-label={t('gl.defect')}>{x.defectNo} · {x.title}<br /><span className="muted small">{x.module} · {x.reportedBy}{x.reportedAt ? `, ${dateTime(x.reportedAt)}` : ''}{x.ownerId ? ` → ${x.ownerId}` : ''}{x.fixedIn ? ` · ${x.fixedIn}` : ''}</span></td>
            <td data-label={t('gl.severity')}>{x.severity}</td><td data-label={t('status')}><StatusBadge status={TONE[x.status]} label={t(`gl.st.${x.status}`)} size="sm" /></td>
            <td data-label={t('gl.triage')}>{d.can.triage && ['OPEN'].includes(x.status) && <button type="button" className="btn btn-small" onClick={() => { setNotice(null); tri.mutate([x, { action: 'triage' }]); }} disabled={tri.isPending} aria-label={t('gl.triageOf', { no: x.defectNo })} data-testid={`gl-triage-${x.id}`}>{t('gl.doTriage')}</button>}</td>
          </tr>)}</tbody>
        </table></div>}
      </Card>
    </>}
  </>;
}

/** The cut-over runbook. A manual step is completed by its owner role or the programme manager, with what was done (checked on press). */
function Cutover({ t, d, roles, refresh }) {
  const { dateTime } = useFormat();
  const R = d.cutover.current; const [detail, setDetail] = useState('');
  const [error, setError] = useState(null); const [notice, setNotice] = useState(null);
  const failed = (e) => { setNotice(null); setError({ form: t('gl.n.saveFailed', { why: whyOf(e) }), fields: {}, status: e.status ?? null }); };
  const plan = useMutation({ mutationFn: (kind) => post('/tst/golive/cutover/runs', { kind }), onSuccess: (r) => { setError(null); setNotice(t('gl.n.planned', { run: r.runNo, k: t(`gl.kind.${r.kind}`) })); refresh(); }, onError: failed });
  const start = useMutation({ mutationFn: (id) => post(`/tst/golive/cutover/runs/${id}/start`), onSuccess: (r) => { setError(null); setNotice(t('gl.n.started', { run: r?.runNo ?? R?.runNo ?? '' })); refresh(); }, onError: failed });
  const done = useMutation({ mutationFn: ([s, result]) => post(`/tst/golive/cutover/steps/${s.id}/complete`, { result, detail: detail.trim() }),
    onSuccess: (r, [s, result]) => { setDetail(''); setError(null); setNotice(t('gl.n.step', { s: s.title, r: t(`gl.st.${result}`) })); refresh(); },
    onError: (e, [s]) => setError({ form: e.status === 409 ? t('gl.n.stepMoved') : t('gl.n.saveFailed', { why: whyOf(e) }), fields: fieldsOf(e, { detail: `st-${s.id}` }), status: e.status ?? null, step: s.id }) });
  const finish = (s, result) => (e) => {
    e?.preventDefault?.();
    if (!check((x) => setError(x && { ...x, step: s.id }), { [`st-${s.id}`]: detail.trim().length < 5 ? t('gl.v.step') : null }, (k) => t('pa.v.summary', { n: k }))) return;
    setError(null); done.mutate([s, result]);
  };
  const goApproved = d.decision?.status === 'APPROVED' && d.decision.recommendation === 'GO';
  const mayDo = (s) => roles.includes(s.ownerRole) || d.can.manage;
  return <>
    {error && !error.step && <p role="alert" className="field-error" data-testid="gl-cutover-error">{error.form}</p>}
    {notice && <p role="status" className="muted small" data-testid="gl-cutover-notice">{notice}</p>}
    {d.can.manage && (!R || !['PLANNED', 'RUNNING'].includes(R.status)) && <div className="actions-row"><button type="button" className="btn btn-primary" onClick={() => plan.mutate('DRY_RUN')} disabled={plan.isPending} data-testid="gl-plan-dry">{t('gl.planDry')}</button>
      {goApproved ? <button type="button" className="btn" onClick={() => plan.mutate('PRODUCTION')} disabled={plan.isPending} data-testid="gl-plan-prod">{t('gl.planProd')}</button> : <span className="small muted" data-testid="gl-prod-needs-go">{t('gl.prodNeedsGo')}</span>}</div>}
    {!R ? <EmptyState title={t('gl.noRun')} message={d.can.manage ? t('gl.noRunBody') : t('gl.noRunViewer')} /> : <Card title={`${R.runNo} · ${t(`gl.kind.${R.kind}`)}`} subtitle={(R.elapsedMinutes != null ? t('gl.window', { m: R.windowMinutes, e: R.elapsedMinutes }) : t('gl.windowOnly', { m: R.windowMinutes }))} testid="gl-run" menu={<StatusBadge status={TONE[R.status]} label={t(`gl.st.${R.status}`)} />}>
      <p className="small muted" data-testid="gl-run-provenance">{R.startedAt ? t('gl.runStarted', { who: R.startedBy ?? '—', at: dateTime(R.startedAt) }) : t('gl.runPlanned')}{R.finishedAt ? ` · ${t('gl.runFinished', { at: dateTime(R.finishedAt) })}` : ''}{R.withinWindow != null ? ` · ${R.withinWindow ? t('gl.inWindow') : t('gl.outOfWindow')}` : ''}</p>
      {R.status === 'PLANNED' && d.can.manage && <button type="button" className="btn btn-primary" onClick={() => start.mutate(R.id)} disabled={start.isPending} data-testid="gl-start">{start.isPending ? t('gl.starting') : t('gl.start')}</button>}
      {start.isPending && <p className="small muted" role="status" data-testid="gl-starting">{t('gl.startingNote')}</p>}
      {R.rollbackPoint && <p className="small">{t('gl.rollbackPoint', { p: R.rollbackPoint })}</p>}
      <ol className="lp-list" data-testid="gl-steps">{R.steps.map((s) => <li key={s.id} data-testid="gl-step" data-code={s.code} data-status={s.status}>
        <StatusBadge status={TONE[s.status]} label={t(`gl.st.${s.status}`)} size="sm" /> <strong>{s.seq}. {s.title}</strong> <span className="muted small">{s.ownerRole} · {s.plannedMinutes}{' '}{t('goLive.min')}{' '}{s.mode === 'AUTO' ? t('gl.auto') : t('gl.manual')}</span>
        {s.detail && <><br /><span className="small">{s.detail}{s.doneBy ? ` · ${s.doneBy}` : ''}{s.finishedAt ? ` · ${dateTime(s.finishedAt)}` : ''}</span></>}
        {s.status === 'RUNNING' && s.mode === 'MANUAL' && !mayDo(s) && <p className="small muted" data-testid={`gl-step-waits-${s.code}`}>{t('gl.stepWaits', { role: s.ownerRole })}</p>}
        {s.status === 'RUNNING' && s.mode === 'MANUAL' && mayDo(s) && <form className="form-grid" onSubmit={finish(s, 'DONE')} noValidate aria-label={s.title}>
          {error?.step === s.id && <FormErrors error={error} labels={{ [`st-${s.id}`]: t('gl.stepNote') }} testid="gl-step-errors" />}
          <Field name={`st-${s.id}`} label={t('gl.stepNote')} hint={t('gl.stepHint')} error={error?.step === s.id ? error : null}><input id={`st-${s.id}`} name={`st-${s.id}`} value={detail} onChange={(e) => setDetail(e.target.value)} maxLength={500} data-testid={`gl-step-note-${s.code}`} /></Field>
          <div className="actions-row"><button type="submit" className="btn btn-primary" disabled={done.isPending} data-testid={`gl-done-${s.code}`}>{t('gl.stepDone')}</button><button type="button" className="btn" disabled={done.isPending} onClick={finish(s, 'FAILED')} data-testid={`gl-failed-${s.code}`}>{t('gl.stepFailed')}</button></div>
        </form>}
      </li>)}</ol>
    </Card>}
    {d.cutover.runs.length > 1 && <Card title={t('gl.runs')} testid="gl-runs"><ul className="lp-list">{d.cutover.runs.map((r) => <li key={r.id}>{r.runNo} · {t(`gl.kind.${r.kind}`)} · <StatusBadge status={TONE[r.status]} label={t(`gl.st.${r.status}`)} size="sm" />{r.elapsedMinutes != null ? ` · ${r.elapsedMinutes} / ${r.windowMinutes} ${t('goLive.min')}` : ''}{r.finishedAt ? ` · ${dateTime(r.finishedAt)}` : ''}</li>)}</ul></Card>}
  </>;
}

/** The go/no-go decision: recorded by the programme manager (checked on Send), approved along PCMGR → CFO → DIR; a return needs its reason. */
function Decision({ t, d, refresh }) {
  const { dateTime } = useFormat();
  const D = d.decision; const C = d.checklist;
  const [v, setV] = useState({ attendees: '', recommendation: 'NO_GO', goLiveAt: '', minutes: '' }); const draft = useDraft();
  const [error, setError] = useState(null); const [notice, setNotice] = useState(null);
  const [returning, setReturning] = useState(false); const [why, setWhy] = useState(''); const [actError, setActError] = useState(null);
  const people = v.attendees.split(',').map((s) => s.trim()).filter(Boolean);
  // the meeting's time is taken at the first send: a send retried after a lost answer is the same request
  const submit = useMutation({ mutationFn: () => (({ key, body }) => post('/tst/golive/decisions', body, key))(draft.send(
    () => ({ meetingAt: new Date().toISOString(), attendees: people, recommendation: v.recommendation, ...(v.goLiveAt ? { goLiveAt: new Date(v.goLiveAt).toISOString() } : {}), minutes: v.minutes.trim() }),
    ({ meetingAt: _at, ...rest }) => rest)),
    onSuccess: (r) => { setError(null); setV({ attendees: '', recommendation: 'NO_GO', goLiveAt: '', minutes: '' }); draft.reset(); setNotice(t('gl.n.decisionSent', { no: r.decisionNo ?? '', rec: t(`gl.rec.${r.recommendation ?? v.recommendation}`) })); refresh(); },
    onError: (e) => setError({ form: e.status === 409 ? t('gl.n.decisionWaiting') : t('gl.n.saveFailed', { why: whyOf(e) }), fields: fieldsOf(e, { attendees: 'gl-att', minutes: 'gl-min', goLiveAt: 'gl-date' }), status: e.status ?? null }) });
  const act = useMutation({ mutationFn: ([action, comment]) => post(`/tst/golive/requests/${D.awaitingMe}/act`, { action, ...(comment ? { comment } : {}) }),
    onSuccess: (r, [action]) => { setActError(null); setReturning(false); setWhy(''); setNotice(t(action === 'approve' ? 'gl.n.approved' : 'gl.n.returned', { no: D.decisionNo })); refresh(); },
    onError: (e) => setActError({ form: t('gl.n.saveFailed', { why: whyOf(e) }), fields: fieldsOf(e, { comment: 'gl-return-reason' }), status: e.status ?? null }) });
  const send = (e) => {
    e.preventDefault();
    const problems = {
      'gl-att': people.length < 2 || people.some((p) => p.length < 2) ? t('gl.v.attendees') : null,
      'gl-date': v.recommendation === 'GO' && !v.goLiveAt ? t('gl.v.goLiveAt') : null,
      'gl-min': v.minutes.trim().length < 20 ? t('gl.v.minutes') : null,
    };
    if (!check(setError, problems, (k) => t('pa.v.summary', { n: k }))) return;
    setError(null); setNotice(null); submit.mutate();
  };
  const sendReturn = (e) => {
    e.preventDefault();
    if (!check(setActError, { 'gl-return-reason': why.trim().length < 5 ? t('gl.v.return') : null }, (k) => t('pa.v.summary', { n: k }))) return;
    act.mutate(['return', why.trim()]);
  };
  return <>
    {notice && <p role="status" className="muted small" data-testid="gl-decision-notice">{notice}</p>}
    <CardGrid>
      {D && <Card title={`${D.decisionNo} · ${t(`gl.rec.${D.recommendation}`)}`} subtitle={t('gl.chain', { chain: D.chain.join(' → ') })} testid="gl-decision" menu={<StatusBadge status={TONE[D.status]} label={t(`gl.st.${D.status}`)} />}>
        <p className="small" data-testid="gl-decision-provenance">{t('gl.meetingOf', { at: dateTime(D.meetingAt), who: D.createdBy ?? '—' })} · {D.attendees.join(', ')}{D.decidedAt ? ` · ${t('gl.decidedAt', { at: dateTime(D.decidedAt) })}` : ''}</p><p>{D.minutes}</p>
        {D.criteria?.length > 0 && <p className="small muted">{t('gl.criteriaThen', { n: D.criteria.length })}</p>}
        {D.goLiveAt && <p className="small">{t('gl.goLiveAt', { at: dateTime(D.goLiveAt) })}</p>}
        {D.awaitingMe && !returning && <FormErrors error={actError} testid="gl-act-errors" />}
        {D.awaitingMe && !returning && <div className="actions-row"><button type="button" className="btn btn-primary" onClick={() => { setNotice(null); act.mutate(['approve']); }} disabled={act.isPending} data-testid="gl-approve">{act.isPending ? t('running') : t('approve')}</button><button type="button" className="btn" onClick={() => { setReturning(true); setActError(null); }} aria-expanded={false} data-testid="gl-return">{t('gl.return')}</button></div>}
        {D.awaitingMe && returning && <form className="form-grid" onSubmit={sendReturn} noValidate aria-label={t('gl.returnWhy')} data-testid="gl-return-form">
          <FormErrors error={actError} labels={{ 'gl-return-reason': t('gl.returnWhy') }} testid="gl-return-errors" />
          <Field name="gl-return-reason" label={t('gl.returnWhy')} hint={t('gl.returnHint')} error={actError}><textarea id="gl-return-reason" name="gl-return-reason" value={why} onChange={(e) => setWhy(e.target.value)} rows={3} maxLength={500} data-testid="gl-return-reason" /></Field>
          <div className="actions-row"><button type="submit" className="btn btn-primary" disabled={act.isPending} data-testid="gl-return-send">{act.isPending ? t('running') : t('gl.returnSend')}</button><button type="button" className="btn" onClick={() => { setReturning(false); setActError(null); }}>{t('cancel')}</button></div>
        </form>}
      </Card>}
      {d.can.manage && D?.status !== 'SUBMITTED' && <Card title={t('gl.meeting')} subtitle={t('gl.meetingNote')} testid="gl-meeting">
        <form className="form-grid" onSubmit={send} noValidate aria-label={t('gl.meeting')}>
          <FormErrors error={error} labels={{ 'gl-att': t('gl.attendees'), 'gl-date': t('gl.goLiveDate'), 'gl-min': t('gl.minutes') }} testid="gl-decision-errors" />
          <Field name="gl-att" label={t('gl.attendees')} hint={t('gl.attendeesHint')} error={error}><input id="gl-att" name="gl-att" value={v.attendees} onChange={(e) => setV({ ...v, attendees: e.target.value })} maxLength={2000} data-testid="gl-attendees" /></Field>
          <Field name="gl-rec" label={t('gl.recommendation')} hint={C.ready ? null : t('gl.goNeeds', { n: C.mandatoryOpen.length })}><select value={v.recommendation} onChange={(e) => setV({ ...v, recommendation: e.target.value })} data-testid="gl-recommendation"><option value="NO_GO">{t('gl.rec.NO_GO')}</option><option value="GO" disabled={!C.ready}>{t('gl.rec.GO')}</option></select></Field>
          {v.recommendation === 'GO' && <Field name="gl-date" label={t('gl.goLiveDate')} error={error}><input id="gl-date" name="gl-date" type="datetime-local" value={v.goLiveAt} onChange={(e) => setV({ ...v, goLiveAt: e.target.value })} data-testid="gl-golive-date" /></Field>}
          <Field name="gl-min" label={t('gl.minutes')} hint={t('gl.minutesHint')} error={error}><textarea id="gl-min" name="gl-min" value={v.minutes} onChange={(e) => setV({ ...v, minutes: e.target.value })} rows={4} maxLength={4000} data-testid="gl-minutes" /></Field>
          <div className="actions-row"><button type="submit" className="btn btn-primary" disabled={submit.isPending} data-testid="gl-submit-decision">{submit.isPending ? t('running') : t('gl.submitDecision')}</button></div>
        </form>
      </Card>}
      {d.can.manage && D?.status === 'SUBMITTED' && <p className="small muted" data-testid="gl-decision-waiting">{t('gl.decisionWaiting')}</p>}
      {!D && !d.can.manage && <EmptyState title={t('gl.noDecision')} message={t('gl.noDecisionBody')} />}
    </CardGrid>
  </>;
}

function Hypercare({ t, d, n, refresh }) {
  const { dateTime } = useFormat();
  const H = d.hypercare; const [notes, setNotes] = useState('');
  const [error, setError] = useState(null); const [notice, setNotice] = useState(null);
  const publish = useMutation({ mutationFn: (date) => post(`/tst/golive/hypercare/days/${date}/publish`, { triageNotes: notes.trim() }),
    onSuccess: (r, date) => { setNotes(''); setError(null); setNotice(t('gl.n.published', { date })); refresh(); },
    onError: (e) => setError({ form: e.status === 409 ? t('gl.n.dayPublished') : t('gl.n.saveFailed', { why: whyOf(e) }), fields: fieldsOf(e, { triageNotes: 'hc-notes' }), status: e.status ?? null }) });
  if (!H) return <EmptyState title={t('gl.noHypercare')} message={t('gl.noHypercareBody')} />;
  const today = H.days[0];
  const send = (e) => {
    e.preventDefault();
    if (!check(setError, { 'hc-notes': notes.trim().length < 10 ? t('gl.v.triage') : null }, (k) => t('pa.v.summary', { n: k }))) return;
    setError(null); publish.mutate(today.date);
  };
  return <>
    {notice && <p role="status" className="muted small" data-testid="gl-hypercare-notice">{notice}</p>}
    <Card title={t('gl.hypercareOf', { from: H.startDate, to: H.endDate })} subtitle={t('gl.warRoom', { list: H.warRoom.join(', ') })} testid="gl-hypercare" menu={<StatusBadge status={TONE[H.status]} label={t(`gl.st.${H.status}`)} />}>
      {today && today.status === 'DRAFT' && d.can.triage && <form className="form-grid" onSubmit={send} noValidate aria-label={t('gl.triageNotes', { date: today.date })}>
        <FormErrors error={error} labels={{ 'hc-notes': t('gl.triageNotes', { date: today.date }) }} testid="gl-publish-errors" />
        <Field name="hc-notes" label={t('gl.triageNotes', { date: today.date })} hint={t('gl.triageHint')} error={error}><textarea id="hc-notes" name="hc-notes" value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} maxLength={4000} data-testid="gl-triage-notes" /></Field>
        <div className="actions-row"><button type="submit" className="btn btn-primary" disabled={publish.isPending} data-testid="gl-publish">{publish.isPending ? t('running') : t('gl.publish')}</button></div>
      </form>}
    </Card>
    <Card title={t('gl.daily')} testid="gl-days">
      {!H.days.length ? <EmptyState compact title={t('gl.noDays')} message={t('gl.noDaysBody')} /> : <div className="table-scroll" role="region" tabIndex={0} aria-label={t('gl.daily')}><table className="data-table" data-testid="gl-day-table">
        <thead><tr><th>{t('gl.date')}</th><th className="num">{t('gl.opened')}</th><th className="num">{t('gl.closed')}</th><th className="num">S1 / S2</th><th className="num">{t('gl.alerts')}</th><th className="num">{t('gl.tickets')}</th><th>{t('status')}</th></tr></thead>
        <tbody>{H.days.map((x) => <tr key={x.id} data-testid="gl-day" data-status={x.status}>
          <td data-label={t('gl.date')}>{x.date}{x.triageNotes ? <><br /><span className="small">{x.triageNotes}</span></> : null}{x.publishedBy ? <><br /><span className="small muted">{t('gl.publishedBy', { who: x.publishedBy, at: x.publishedAt ? dateTime(x.publishedAt) : '—' })}</span></> : null}</td><td data-label={t('gl.opened')} className="num">{n(x.opened)}</td><td data-label={t('gl.closed')} className="num">{n(x.closed)}</td>
          <td data-label="S1 / S2" className="num">{n(x.openBy.S1)} / {n(x.openBy.S2)}</td><td data-label={t('gl.alerts')} className="num">{n(x.kpis.alerts)}</td><td data-label={t('gl.tickets')} className="num">{n(x.kpis.ticketsOpened)}</td>
          <td data-label={t('status')}><StatusBadge status={TONE[x.status]} label={t(`gl.st.${x.status}`)} size="sm" /></td>
        </tr>)}</tbody>
        <tfoot className="sticky-total"><tr><th scope="row">{t('gl.daysTotal', { n: n(H.days.length) })}</th><td className="num" data-label={t('gl.opened')}>{n(H.days.reduce((a, x) => a + x.opened, 0))}</td><td className="num" data-label={t('gl.closed')}>{n(H.days.reduce((a, x) => a + x.closed, 0))}</td><td colSpan={4} /></tr></tfoot>
      </table></div>}
    </Card>
  </>;
}
