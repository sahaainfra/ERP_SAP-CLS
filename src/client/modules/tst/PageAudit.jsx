import { useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { authHeaders } from '../../platform/api/index.js';
import Chart from '../../platform/charts/Chart.jsx';
import { Card } from '../../platform/design/Card.jsx';
import { KpiRow, KpiTile } from '../../platform/design/Kpi.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { browserTransport, uploadFile } from '../../platform/files/upload.js';
import { useFormat, useT } from '../../platform/i18n/index.js';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSearch } from '../eng/common.js';
import { ExportOutcome, FormErrors, Missing, check, useExport } from '../ai/aiParts.jsx';
import { COLOUR, Pager, ParamPanel, SearchField, TONE, download, go, post, qs, read } from './common.jsx';

// Part 30.03: Page Completion Audit (technical console, analytical report §3.5). The go-live verdict (BR-01), the pages by module, the key
// figures, the parameters, then every page of the inventory with its crawl, static scan and manual audit; a page opens its panel: the audits,
// their defects (mark fixed with the commit and test, or reschedule with the owner's approval) and the manual audit by role with evidence.
const BASE = '/admin/page-audit';
const transport = browserTransport(authHeaders);

export function PageAudit() {
  const t = useT('tst');
  const { number } = useFormat();
  const search = useSearch();
  const cache = useQueryClient();
  usePageTitle(t('pa.title'));
  const params = { module: search.get('module') ?? '', status: search.get('status') ?? '', q: search.get('q') ?? '', nav: search.get('nav') ?? '', page: search.get('page') ?? '' };
  const code = search.get('code');
  const q = useQuery({ queryKey: ['tst', 'pages', params], queryFn: () => read(`/tst/page-audits${qs(params)}`), retry: false, placeholderData: (p) => p });
  const scan = useMutation({ mutationFn: () => post('/tst/page-audits/static-scan'), onSuccess: () => cache.invalidateQueries({ queryKey: ['tst', 'pages'] }) });
  const x = useExport();
  if (q.error?.status === 403) return <NoPermission what={t('pa.noPermission')} permission="tst.page_audit.view" />;
  if (q.isPending) return <section><PageHeader title={t('pa.title')} /><Skeleton label={t('pa.title')} rows={8} /></section>;
  if (q.error) return <section><PageHeader title={t('pa.title')} /><ErrorState error={q.error} onRetry={q.refetch} /></section>;
  const d = q.data; const T = d.totals;
  const n = (v) => number(String(v ?? 0), { decimals: 0 });
  const set = (patch) => go(BASE, patch);
  const chart = { categories: d.byModule.map((m) => m.module), series: [
    { name: t('st.PASS'), colour: COLOUR.PASS, values: d.byModule.map((m) => m.pass), drill: d.byModule.map((m) => `${BASE}?module=${m.module}&status=PASS`) },
    { name: t('st.FAIL'), colour: COLOUR.FAIL, values: d.byModule.map((m) => m.fail), drill: d.byModule.map((m) => `${BASE}?module=${m.module}&status=FAIL`) },
    { name: t('st.NOT_TESTED'), colour: COLOUR.OTHER, values: d.byModule.map((m) => m.notTested), drill: d.byModule.map((m) => `${BASE}?module=${m.module}&status=NOT_TESTED`) },
  ] };
  const filters = [params.module, params.status && t(`st.${params.status}`), params.nav && t('pa.navOnly'), params.q && `"${params.q}"`].filter(Boolean);
  // the file holds what the list shows: the same module, status, navigation and search
  const menu = d.can.export ? ['xlsx', 'csv', 'pdf'].map((f) => ({ label: t('exportAs', { f: f.toUpperCase() }), testid: `pa-export-${f}`, disabled: x.busy,
    onClick: () => x.get(() => download('/tst/page-audits/export', { module: params.module, status: params.status, nav: params.nav, q: params.q, format: f }, `page-completion-audit.${f}`), t('pa.x.saved', { f: f.toUpperCase(), n: n(d.total), filters: filters.length ? ` · ${filters.join(' · ')}` : '' })) })) : [];
  return <section aria-labelledby="pa-h" className="tst-cls" data-testid="tst-page-audit" data-blocked={d.goLive.blocked ? 'yes' : 'no'}>
    <PageHeader id="pa-h" title={t('pa.title')} subtitle={t('pa.subtitle', { n: n(T.pages) })}
      status={<StatusBadge status={d.goLive.blocked ? 'REJECTED' : 'APPROVED'} label={d.goLive.blocked ? t('pa.blocked') : t('pa.clear')} variant="solid" />}
      actions={d.can.run ? <button type="button" className="btn btn-primary" onClick={() => scan.mutate()} disabled={scan.isPending} data-testid="pa-scan">{scan.isPending ? t('running') : t('pa.scan')}</button> : null} menu={menu} />
    <p className="muted small" data-testid="pa-asof">{t('pa.scope', { n: n(T.pages), nav: n(T.businessNav), runs: d.runs.length ? t('pa.lastRun', { no: d.runs[0].runNo, kind: t(`pa.kind.${d.runs[0].kind}`) }) : t('pa.noRunYet') })}</p>
    {scan.error && <p className="field-error" role="alert" data-testid="pa-scan-error">{scan.error.status === 409 ? t('pa.n.scanBusy') : t('pa.n.scanFailed', { why: scan.error.message ?? String(scan.error) })}</p>}
    {scan.isPending && <p className="muted small" role="status">{t('pa.n.scanning')}</p>}
    {x.busy && <p className="muted small" role="status" data-testid="pa-exporting">{t('im.x.saving')}</p>}
    <ExportOutcome x={x} testid="pa-export-outcome" />
    {scan.data && <p className="mdm-banner" role="status" data-testid="pa-scan-result">{t('pa.scanned', { n: n(scan.data.pages), f: n(scan.data.failed) })}</p>}
    <Card title={t('pa.byModule')} testid="pa-chart"><Chart type="stacked" data={chart} title={t('pa.byModule')} onDrill={(to) => navigateTo(to)} exportName="pages-by-module" /></Card>
    <KpiRow testid="pa-tiles" label={t('pa.title')}>
      <KpiTile testid="pa-blocking" label={t('pa.blocking')} kind="risk" value={`${n(T.businessNavBlocking)} / ${n(T.businessNav)}`} tone={T.businessNavBlocking ? 'error' : 'success'} to={`${BASE}?nav=1`}>{t('pa.blockingNote')}</KpiTile>
      <KpiTile testid="pa-pass" label={t('st.PASS')} kind="quality" value={n(T.passed)} tone="success" to={`${BASE}?status=PASS`} />
      <KpiTile testid="pa-fail" label={t('st.FAIL')} kind="quality" value={n(T.failed)} tone={T.failed ? 'error' : 'success'} to={`${BASE}?status=FAIL`} />
      <KpiTile label={t('st.NOT_TESTED')} kind="count" value={n(T.notTested)} tone={T.notTested ? 'warning' : 'success'} to={`${BASE}?status=NOT_TESTED`} />
      <KpiTile label={t('pa.openDefects')} kind="risk" value={n(T.openDefects)} tone={T.openDefects ? 'error' : 'success'} to={`${BASE}?status=FAIL`}>{t('pa.rescheduled', { n: n(T.rescheduled) })}</KpiTile>
      <KpiTile label={t('pa.manual')} kind="people" value={n(T.manual)} to={`${BASE}?status=PASS`} />
    </KpiRow>
    {code && <PagePanel code={code} t={t} n={n} roles={d.roles} checklist={d.checklist} canRecord={d.can.record} onClose={() => set({ code: '' })} />}
    <ParamPanel label={t('params')} done={t('done')} count={[params.module, params.status, params.q, params.nav].filter(Boolean).length} testid="pa-params">
      <Field name="pa-module" label={t('module')}><select value={params.module} onChange={(e) => set({ module: e.target.value })} data-testid="pa-f-module"><option value="">{t('all')}</option>{d.modules.map((m) => <option key={m} value={m}>{m}</option>)}</select></Field>
      <Field name="pa-status" label={t('status')}><select value={params.status} onChange={(e) => set({ status: e.target.value })} data-testid="pa-f-status"><option value="">{t('all')}</option>{['PASS', 'FAIL', 'NOT_TESTED'].map((s) => <option key={s} value={s}>{t(`st.${s}`)}</option>)}</select></Field>
      <label className="check"><input type="checkbox" checked={params.nav === '1'} onChange={(e) => set({ nav: e.target.checked ? '1' : '' })} data-testid="pa-f-nav" /> {t('pa.navOnly')}</label>
      <SearchField id="pa-q" label={t('pa.searchPage')} value={params.q} onSearch={(v) => set({ q: v })} t={t} testid="pa-search" />
    </ParamPanel>
    <div className="actions-row" data-testid="pa-filter-summary"><p className="muted small" role="status">{t('pa.showing', { n: n(d.total), filters: filters.length ? ` · ${filters.join(' · ')}` : '' })}</p>
      {filters.length > 0 && <button type="button" className="btn" onClick={() => set({ module: '', status: '', q: '', nav: '' })} data-testid="pa-clear">{t('clear')}</button>}</div>
    {!d.rows.length ? <EmptyState title={t('pa.none')} message={t('pa.noneBody')} action={<button type="button" className="btn" onClick={() => set({ module: '', status: '', q: '', nav: '' })}>{t('clear')}</button>} /> : <>
      <div className="table-scroll"><table className="data-table" data-testid="pa-table">
        <thead><tr><th>{t('pa.page')}</th><th>{t('module')}</th><th>{t('pa.owner')}</th><th>{t('pa.crawl')}</th><th>{t('pa.static')}</th><th>{t('pa.manualCol')}</th><th className="num">{t('pa.defects')}</th><th>{t('status')}</th></tr></thead>
        <tbody>{d.rows.map((p) => <tr key={p.code} data-testid="pa-row" data-code={p.code} data-status={p.status}>
          <td data-label={t('pa.page')}><Link to={`${BASE}?${new URLSearchParams({ ...Object.fromEntries(Object.entries(params).filter(([, v]) => v)), code: p.code })}`}>{p.label}</Link><br /><span className="muted small">{p.route}{p.inNav ? ` · ${t('pa.inNav')}` : ''}</span></td>
          <td data-label={t('module')}>{p.module}</td><td data-label={t('pa.owner')}>{p.owner}</td>
          <td data-label={t('pa.crawl')} className="small">{p.crawl.length ? p.crawl.map((c) => `${t(`vp.${c.viewport}`)} ${t(`st.${c.status}`)}`).join(' · ') : '—'}</td>
          <td data-label={t('pa.static')}>{p.staticStatus ? t(`st.${p.staticStatus}`) : '—'}</td>
          <td data-label={t('pa.manualCol')}>{p.manualStatus ? `${t(`st.${p.manualStatus}`)} (${p.manualRole})` : '—'}</td>
          <td data-label={t('pa.defects')} className="num">{n(p.openDefects)}</td>
          <td data-label={t('status')}><StatusBadge status={TONE[p.status]} label={t(`st.${p.status}`)} size="sm" /></td>
        </tr>)}</tbody>
        <tfoot className="sticky-total"><tr><th scope="row" colSpan={7}>{t('pa.total', { n: n(d.total), pass: n(T.passed), fail: n(T.failed) })}</th><td data-label={t('status')}>{d.goLive.blocked ? t('pa.blocked') : t('pa.clear')}</td></tr></tfoot>
      </table></div>
      <Pager page={d.page} pageSize={d.pageSize} total={d.total} onPage={(p) => set({ page: p })} t={t} testid="pa-pager" />
    </>}
    <Card title={t('pa.runs')} testid="pa-runs">{!d.runs.length ? <EmptyState compact title={t('pa.noRuns')} message={t('pa.noRunsBody')} /> : <ul className="lp-list">{d.runs.map((r) => <li key={r.id} data-testid="pa-run">{t('pa.runLine', { no: r.runNo, kind: t(`pa.kind.${r.kind}`), vp: r.viewport ? t(`vp.${r.viewport}`) : '', n: n(r.pages), f: n(r.failed), by: r.by })}</li>)}</ul>}</Card>
  </section>;
}

const whyOf = (e) => e?.message ?? String(e);

function PagePanel({ code, t, n, roles, checklist, canRecord, onClose }) {
  const cache = useQueryClient();
  const q = useQuery({ queryKey: ['tst', 'page', code], queryFn: () => read(`/tst/page-audits/pages/${encodeURIComponent(code)}`), retry: false });
  const [form, setForm] = useState(null);
  const [act, setAct] = useState(null);
  const [rej, setRej] = useState(null);
  const [notice, setNotice] = useState(null);
  const refresh = () => { cache.invalidateQueries({ queryKey: ['tst', 'page', code] }); cache.invalidateQueries({ queryKey: ['tst', 'pages'] }); };
  const doAct = useMutation({ mutationFn: ({ fn }) => fn(), onSuccess: (_r, v) => { setAct(null); setRej(null); setNotice(v.done); refresh(); } });
  if (q.isPending) return <Card title={code}><Skeleton label={code} rows={4} /></Card>;
  if (q.error?.status === 404) return <Card title={code} testid="pa-panel"><Missing title={t('pa.m.page')} body={t('pa.m.pageBody', { code })} back={t('pa.m.back')} onBack={onClose} /></Card>;
  if (q.error) return <Card title={code}><ErrorState error={q.error} onRetry={q.refetch} /></Card>;
  const d = q.data; const p = d.page;
  const failed = doAct.error ? <div className="field-error" role="alert" data-testid="pa-act-error"><p>{doAct.error.status === 409 ? t('pa.n.changed') : t('pa.n.actFailed', { why: whyOf(doAct.error) })}</p>
    {doAct.error.status === 409 && <button type="button" className="btn" onClick={() => { doAct.reset(); setAct(null); setRej(null); refresh(); }} data-testid="pa-reload">{t('pa.n.reload')}</button>}</div> : null;
  const sendDefect = (a, x) => {
    const problems = act.kind === 'fix'
      ? { [`fix-${a.id}-${x.no}`]: act.fixRef.trim().length < 5 ? t('pa.v.fixRef') : null }
      : { [`part-${a.id}-${x.no}`]: /^\d{2}\.\d{2}$/.test(act.targetPart.trim()) ? null : t('pa.v.part'), [`why-${a.id}-${x.no}`]: act.reason.trim().length < 5 ? t('pa.v.reason') : null };
    if (!check((e) => setAct({ ...act, error: e }), problems, (k) => t('pa.v.summary', { n: k }))) return;
    doAct.mutate(act.kind === 'fix'
      ? { fn: () => post(`/tst/page-audits/${a.id}/defects/${x.no}/fix`, { fixRef: act.fixRef.trim() }, act.key), done: t('pa.n.fixed', { title: x.title }) }
      : { fn: () => post(`/tst/page-audits/${a.id}/defects/${x.no}/reschedule`, { targetPart: act.targetPart.trim(), reason: act.reason.trim() }, act.key), done: t('pa.n.rescheduled', { title: x.title, part: act.targetPart.trim() }) });
  };
  const sendReject = (r) => {
    if (!check((e) => setRej({ ...rej, error: e }), { [`rej-${r.id}`]: rej.comment.trim().length < 5 ? t('pa.v.comment') : null }, (k) => t('pa.v.summary', { n: k }))) return;
    doAct.mutate({ fn: () => post(`/tst/page-audits/reschedules/${r.id}/act`, { action: 'reject', comment: rej.comment.trim() }), done: t('pa.n.rejected', { defect: r.payload.defect }) });
  };
  return <Card title={`${p.label} · ${p.route}`} subtitle={t('pa.panelFacts', { module: p.module, owner: p.owner, pattern: p.pattern ?? '—', file: p.file ?? '—' })} testid="pa-panel"
    menu={<button type="button" className="btn btn-small" onClick={onClose} data-testid="pa-panel-close">{t('close')}</button>}>
    <p><StatusBadge status={TONE[p.status]} label={t(`st.${p.status}`)} /> <Link to={p.route}>{t('pa.openPage')}</Link></p>
    {notice && <p className="muted small" role="status" data-testid="pa-notice">{notice}</p>}
    {failed}
    {canRecord && !form && <button type="button" className="btn btn-primary" onClick={() => { setNotice(null); setForm({ key: globalThis.crypto.randomUUID(), roleTested: roles[0] ?? 'PM', checklist: Object.fromEntries(checklist.map((c) => [c.code, { result: 'PASS', note: '' }])), defects: [], notes: '', shot: null }); }} data-testid="pa-record">{t('pa.record')}</button>}
    {form && <AuditForm form={form} setForm={setForm} t={t} roles={roles} checklist={checklist} code={code} onDone={(text) => { setForm(null); setNotice(text); refresh(); }} />}
    {d.requests.length > 0 && <div data-testid="pa-requests"><h3>{t('pa.requests')}</h3><ul className="lp-list">{d.requests.map((r) => <li key={r.id} data-testid="pa-request" data-status={r.status}>
      {t('pa.requestLine', { defect: r.payload.defect, part: r.payload.targetPart, by: r.requestedBy, status: t(`rq.${r.status}`) })} — {r.reason}
      {r.canDecide && <span className="actions-row"><button type="button" className="btn btn-small btn-primary" disabled={doAct.isPending} onClick={() => doAct.mutate({ fn: () => post(`/tst/page-audits/reschedules/${r.id}/act`, { action: 'approve' }), done: t('pa.n.approved', { defect: r.payload.defect }) })} data-testid="pa-request-approve">{t('approve')}</button>
        <button type="button" className="btn btn-small" onClick={() => setRej({ id: r.id, comment: '', error: null })} data-testid="pa-request-reject">{t('reject')}</button></span>}
      {rej?.id === r.id && <form className="tst-search" noValidate onSubmit={(e) => { e.preventDefault(); sendReject(r); }} data-testid="pa-reject-form">
        <FormErrors error={rej.error} labels={{ [`rej-${r.id}`]: t('pa.rejectWhy') }} testid="pa-reject-errors" />
        <Field name={`rej-${r.id}`} label={t('pa.rejectWhy')} error={rej.error}><input id={`rej-${r.id}`} name={`rej-${r.id}`} value={rej.comment} onChange={(e) => setRej({ ...rej, comment: e.target.value })} maxLength={500} /></Field>
        <div className="actions-row"><button type="submit" className="btn btn-primary" disabled={doAct.isPending} data-testid="pa-reject-send">{t('reject')}</button><button type="button" className="btn" onClick={() => setRej(null)}>{t('cancel')}</button></div>
      </form>}
    </li>)}</ul></div>}
    {!d.audits.length ? <EmptyState compact title={t('pa.noAudits')} message={t('pa.noAuditsBody')} /> : <div className="table-scroll"><table className="data-table" data-testid="pa-audits">
      <thead><tr><th>{t('pa.kindCol')}</th><th>{t('pa.role')}</th><th>{t('pa.defects')}</th><th>{t('status')}</th></tr></thead>
      <tbody>{d.audits.map((a) => <tr key={a.id} data-testid="pa-audit" data-kind={a.kind} data-status={a.status}>
        <td data-label={t('pa.kindCol')}>{t(`pa.kind.${a.kind}`)}{a.viewport ? ` · ${t(`vp.${a.viewport}`)}` : ''}<br /><span className="muted small">{a.testedBy} · {a.testedAt?.slice(0, 16).replace('T', ' ')}</span>{a.evidence.length ? <><br /><span className="small">{t('pa.evidenceN', { n: a.evidence.length })}</span></> : null}</td>
        <td data-label={t('pa.role')}>{a.roleTested}</td>
        <td data-label={t('pa.defects')} className="small">{!a.defects.length ? '—' : <ul className="lp-list">{a.defects.map((x) => <li key={x.no} data-testid="pa-defect" data-status={x.status}>
          <StatusBadge status={TONE[x.status ?? 'OPEN']} label={t(`ds.${x.status ?? 'OPEN'}`)} size="sm" /> {x.title}{x.targetPart ? ` → ${x.targetPart}` : ''}{x.fixRef ? ` · ${x.fixRef}` : ''}
          {canRecord && (x.status ?? 'OPEN') === 'OPEN' && <span className="actions-row">
            <button type="button" className="btn btn-small" onClick={() => { doAct.reset(); setAct({ id: a.id, no: x.no, kind: 'fix', fixRef: '', key: globalThis.crypto.randomUUID(), error: null }); }} data-testid="pa-defect-fix">{t('pa.fix')}</button>
            <button type="button" className="btn btn-small" onClick={() => { doAct.reset(); setAct({ id: a.id, no: x.no, kind: 'reschedule', targetPart: '', reason: '', key: globalThis.crypto.randomUUID(), error: null }); }} data-testid="pa-defect-reschedule">{t('pa.reschedule')}</button></span>}
          {act && act.id === a.id && act.no === x.no && <form className="tst-search" noValidate onSubmit={(e) => { e.preventDefault(); sendDefect(a, x); }} data-testid="pa-defect-form">
            <FormErrors error={act.error} labels={{ [`fix-${a.id}-${x.no}`]: t('pa.fixRef'), [`part-${a.id}-${x.no}`]: t('pa.targetPart'), [`why-${a.id}-${x.no}`]: t('pa.reason') }} testid="pa-defect-errors" />
            {act.kind === 'fix' ? <Field name={`fix-${a.id}-${x.no}`} label={t('pa.fixRef')} hint={t('pa.fixRefHint')} error={act.error}><input id={`fix-${a.id}-${x.no}`} name={`fix-${a.id}-${x.no}`} value={act.fixRef} onChange={(e) => setAct({ ...act, fixRef: e.target.value })} maxLength={200} data-testid="pa-fix-ref" /></Field>
              : <><Field name={`part-${a.id}-${x.no}`} label={t('pa.targetPart')} hint={t('pa.partHint')} error={act.error}><input id={`part-${a.id}-${x.no}`} name={`part-${a.id}-${x.no}`} value={act.targetPart} onChange={(e) => setAct({ ...act, targetPart: e.target.value })} inputMode="decimal" placeholder="30.08" data-testid="pa-target-part" /></Field>
                <Field name={`why-${a.id}-${x.no}`} label={t('pa.reason')} error={act.error}><input id={`why-${a.id}-${x.no}`} name={`why-${a.id}-${x.no}`} value={act.reason} onChange={(e) => setAct({ ...act, reason: e.target.value })} maxLength={500} data-testid="pa-reason" /></Field></>}
            <div className="actions-row"><button type="submit" className="btn btn-primary" disabled={doAct.isPending} data-testid="pa-defect-save">{doAct.isPending ? t('saving') : t('save')}</button><button type="button" className="btn" onClick={() => setAct(null)}>{t('cancel')}</button></div>
          </form>}
        </li>)}</ul>}</td>
        <td data-label={t('status')}><StatusBadge status={TONE[a.status]} label={t(`st.${a.status}`)} size="sm" /></td>
      </tr>)}</tbody>
    </table></div>}
    {d.scan.available && <p className="small muted" data-testid="pa-scan-now">{d.scan.findings.length ? t('pa.scanNow', { n: n(d.scan.findings.length) }) : t('pa.scanClean')}</p>}
  </Card>;
}

const MAX_SHOT = 10 * 1024 * 1024;

/** A manual audit of a page: each failed point says what fails, each defect has a title, the photo is an image of at most 10 MB; checked on
 * Save with a summary linked to each field. One idempotency key per draft: a save retried after a lost answer records one audit. When the
 * audit is saved but its photo is not attached, the form says so and attaches only the photo again. */
function AuditForm({ form, setForm, t, roles, checklist, code, onDone }) {
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const saved = useRef(null);
  const setPoint = (c, patch) => setForm({ ...form, checklist: { ...form.checklist, [c]: { ...form.checklist[c], ...patch } } });
  const labels = Object.fromEntries([...checklist.map((c) => [`note-${c.code}`, `${c.code} ${t('pa.whatFails')}`]), ...form.defects.map((_, i) => [`dt-${i}`, `${t('pa.defectTitle')} ${i + 1}`]), ['pa-shot', t('pa.evidence')]]);
  const save = async (e) => {
    e.preventDefault();
    const problems = {
      ...Object.fromEntries(checklist.map((c) => [`note-${c.code}`, form.checklist[c.code].result === 'FAIL' && form.checklist[c.code].note.trim().length < 3 ? t('pa.v.note') : null])),
      ...Object.fromEntries(form.defects.map((x, i) => [`dt-${i}`, x.title.trim().length < 5 ? t('pa.v.defect') : null])),
      'pa-shot': form.shot && (!/^image\//.test(form.shot.type) || form.shot.size > MAX_SHOT) ? t('pa.v.shot') : null,
    };
    if (!check(setError, problems, (k) => t('pa.v.summary', { n: k }))) return;
    setBusy(true); setError(null);
    try {
      if (!saved.current) saved.current = await post('/tst/page-audits', { pageCode: code, roleTested: form.roleTested, checklist: checklist.map((c) => ({ code: c.code, result: form.checklist[c.code].result, ...(form.checklist[c.code].note.trim() ? { note: form.checklist[c.code].note.trim() } : {}) })), defects: form.defects.map((x) => ({ title: x.title.trim(), severity: x.severity })), ...(form.notes.trim() ? { notes: form.notes.trim() } : {}) }, form.key);
      if (form.shot) {
        try { const stored = await uploadFile(form.shot, { transport, entity: 'tst_page_audit', entityId: saved.current.id, stripExif: true }); await post(`/tst/page-audits/${saved.current.id}/evidence`, { fileId: stored.id }, `${form.key}-shot`); }
        catch (x) { setError({ form: t('pa.n.shotFailed', { why: whyOf(x) }), fields: { 'pa-shot': t('pa.n.shotAgain') }, status: null }); return; }
      }
      onDone(t('pa.n.recorded', { role: form.roleTested, n: form.defects.length }));
    } catch (x) { setError({ form: x.status === 409 ? t('pa.n.changed') : t('pa.n.saveFailed', { why: whyOf(x) }), fields: {}, status: x.status ?? null }); } finally { setBusy(false); }
  };
  return <form className="mdm-panel" onSubmit={save} noValidate aria-label={t('pa.record')} data-testid="pa-form">
    <h3>{t('pa.record')}</h3>
    <FormErrors error={error} labels={labels} testid="pa-form-errors" />
    {saved.current && <p className="muted small" role="status" data-testid="pa-form-saved">{t('pa.n.savedOnly')}</p>}
    <Field name="pa-role" label={t('pa.role')}><select id="pa-role" name="pa-role" value={form.roleTested} disabled={Boolean(saved.current)} onChange={(e) => setForm({ ...form, roleTested: e.target.value })} data-testid="pa-form-role">{roles.map((r) => <option key={r} value={r}>{r}</option>)}</select></Field>
    <fieldset disabled={Boolean(saved.current)}><legend>{t('pa.checklist')}</legend>
      {checklist.map((c) => <div key={c.code} className="pa-point" data-testid="pa-point" data-code={c.code}>
        <p><strong>{c.code}</strong> {c.label}</p>
        <div className="actions-row" role="radiogroup" aria-label={c.label}>{['PASS', 'FAIL', 'NA'].map((v) => <label key={v} className="check"><input type="radio" name={`pt-${c.code}`} checked={form.checklist[c.code].result === v} onChange={() => setPoint(c.code, { result: v })} data-testid={`pa-point-${c.code}-${v}`} /> {t(`res.${v}`)}</label>)}</div>
        {form.checklist[c.code].result === 'FAIL' && <Field name={`note-${c.code}`} label={t('pa.whatFails')} error={error}><input id={`note-${c.code}`} name={`note-${c.code}`} value={form.checklist[c.code].note} onChange={(e) => setPoint(c.code, { note: e.target.value })} required maxLength={500} data-testid={`pa-note-${c.code}`} /></Field>}
      </div>)}
    </fieldset>
    <fieldset disabled={Boolean(saved.current)}><legend>{t('pa.defectsLegend')}</legend>
      {form.defects.map((x, i) => <div key={i} className="form-grid" data-testid="pa-form-defect">
        <Field name={`dt-${i}`} label={t('pa.defectTitle')} error={error}><input id={`dt-${i}`} name={`dt-${i}`} value={x.title} onChange={(e) => setForm({ ...form, defects: form.defects.map((y, j) => (j === i ? { ...y, title: e.target.value } : y)) })} required maxLength={300} data-testid="pa-defect-title" /></Field>
        <Field name={`ds-${i}`} label={t('pa.severity')}><select id={`ds-${i}`} name={`ds-${i}`} value={x.severity} onChange={(e) => setForm({ ...form, defects: form.defects.map((y, j) => (j === i ? { ...y, severity: e.target.value } : y)) })} data-testid="pa-defect-severity">{['CRITICAL', 'MAJOR', 'MINOR'].map((v) => <option key={v} value={v}>{t(`sev.${v}`)}</option>)}</select></Field>
        <div className="actions-row"><button type="button" className="btn" onClick={() => setForm({ ...form, defects: form.defects.filter((_, j) => j !== i) })} data-testid="pa-remove-defect">{t('pa.removeDefect')}</button></div>
      </div>)}
      <button type="button" className="btn btn-small" onClick={() => setForm({ ...form, defects: [...form.defects, { title: '', severity: 'MAJOR' }] })} data-testid="pa-add-defect">{t('pa.addDefect')}</button>
    </fieldset>
    <Field name="pa-notes" label={t('pa.notes')}><textarea id="pa-notes" name="pa-notes" value={form.notes} disabled={Boolean(saved.current)} onChange={(e) => setForm({ ...form, notes: e.target.value })} maxLength={2000} rows={2} data-testid="pa-form-notes" /></Field>
    <Field name="pa-shot" label={t('pa.evidence')} hint={t('pa.shotHint')} error={error}><input id="pa-shot" name="pa-shot" type="file" accept="image/*" capture="environment" onChange={(e) => setForm({ ...form, shot: e.target.files?.[0] ?? null })} data-testid="pa-form-shot" /></Field>
    <div className="actions-row"><button type="submit" className="btn btn-primary" disabled={busy} data-testid="pa-form-save">{busy ? t('saving') : saved.current ? t('pa.attachAgain') : t('pa.save')}</button>
      <button type="button" className="btn" onClick={() => (saved.current ? onDone(t('pa.n.savedNoShot')) : setForm(null))}>{saved.current ? t('close') : t('cancel')}</button></div>
  </form>;
}
