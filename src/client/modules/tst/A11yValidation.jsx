import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Chart from '../../platform/charts/Chart.jsx';
import { Card, CardGrid } from '../../platform/design/Card.jsx';
import { KpiRow, KpiTile } from '../../platform/design/Kpi.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { useFormat, useT } from '../../platform/i18n/index.js';
import { Field, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSearch } from '../eng/common.js';
import { ExportOutcome, FormErrors, Missing, check, useExport } from '../ai/aiParts.jsx';
import { COLOUR, Pager, ParamPanel, SearchField, TONE, download, go, post, qs, read } from './common.jsx';

// Part 30.07: Accessibility & Device Validation Results (analytical report). The verdict (BR-01: no serious or critical finding on a business
// page) and the sign-off head the page, with the scope of the latest sweeps; the chart of pages with findings by width comes first, then the
// key figures, the device matrix with each device's last journeys, the rules found most, screen-reader sessions, and the issues as a list
// (a search, the parameters in a bottom sheet on a phone, the filter summary, cards on a phone, a sticky total). An issue opens its panel
// (`?result=`): violations, who recorded it, the history of its page, fixed with a commit; the next passing run re-tests it. Nothing swept
// is said as not tested, never as zero findings.
const BASE = '/admin/accessibility-validation';
const ISSUE_TONE = { OPEN: 'REJECTED', FIXED: 'SUBMITTED', RETESTED: 'APPROVED', NONE: 'DRAFT' };
const COMMIT = /^[0-9a-f]{7,40}$/;
const whyOf = (e) => e?.message ?? String(e);

export function A11yValidation() {
  const t = useT('tst');
  const { number, dateTime } = useFormat();
  const search = useSearch();
  const cache = useQueryClient();
  usePageTitle(t('ax.title'));
  const params = { kind: search.get('kind') ?? '', width: search.get('width') ?? '', issue: search.get('issue') ?? '', q: search.get('q') ?? '', page: search.get('page') ?? '' };
  const open = search.get('result');
  const q = useQuery({ queryKey: ['tst', 'a11y', params], queryFn: () => read(`/tst/a11y${qs(params)}`), retry: false, placeholderData: (p) => p });
  const [form, setForm] = useState(false);
  const [notice, setNotice] = useState(null);
  const [refusing, setRefusing] = useState(false);
  const [refusal, setRefusal] = useState('');
  const [error, setError] = useState(null);
  const x = useExport();
  const refresh = () => cache.invalidateQueries({ queryKey: ['tst', 'a11y'] });
  const sign = useMutation({ mutationFn: () => post('/tst/a11y/signoff', { reason: t('ax.signReason') }), onSuccess: () => { setNotice(t('ax.n.asked')); refresh(); } });
  const decide = useMutation({ mutationFn: ([id, action, comment]) => post(`/tst/a11y/signoff/${id}/act`, { action, ...(comment ? { comment } : {}) }),
    onSuccess: (_r, [, action]) => { setRefusing(false); setRefusal(''); setError(null); setNotice(t(action === 'approve' ? 'ax.n.approved' : 'ax.n.refused')); refresh(); },
    onError: (e) => setError({ form: t('ax.n.actFailed', { why: whyOf(e) }), fields: {}, status: e.status ?? null }) });
  const n = (v) => (v == null ? '—' : number(String(v), { decimals: 0 }));
  const set = (patch) => go(BASE, { ...patch, page: patch.page ?? '' });

  if (q.error?.status === 403) return <NoPermission what={t('ax.noPermission')} permission="tst.a11y.view" />;
  if (q.isPending) return <section><PageHeader title={t('ax.title')} /><Skeleton label={t('ax.title')} rows={8} /></section>;
  if (q.error) return <section><PageHeader title={t('ax.title')} /><ErrorState error={q.error} onRetry={q.refetch} /></section>;
  const d = q.data; const V = d.verdict;
  const verdict = !V.swept ? 'NOT_TESTED' : V.blocked ? 'FAIL' : 'PASS';
  // the parameters of the list, said in words (the issue scope is "open or fixed" when none is chosen, as on the server)
  const filters = [params.kind && t(`ax.kind.${params.kind}`), params.width && t('a11yValidation.px2', { w: params.width }), t(`ax.is.${params.issue || 'ACTIVE'}`), params.q && `"${params.q}"`].filter(Boolean);
  const scope = ` · ${filters.join(' · ')}`;
  const filtered = Boolean(params.kind || params.width || params.issue || params.q);
  const menu = d.can.export ? ['xlsx', 'csv', 'pdf'].map((f) => ({ label: t('exportAs', { f: f.toUpperCase() }), testid: `ax-export-${f}`, disabled: x.busy,
    onClick: () => x.get(() => download('/tst/a11y/export', { kind: params.kind, width: params.width, issue: params.issue, q: params.q, format: f }, `accessibility-validation.${f}`), t('ax.x.saved', { f: f.toUpperCase(), n: n(d.results.total), filters: scope })) })) : [];
  const actions = <>{d.can.record && <button type="button" className="btn" onClick={() => { setForm(true); setNotice(null); }} aria-expanded={form} data-testid="ax-record">{t('ax.record')}</button>}{d.can.signoff && !V.blocked && V.swept && d.signoff?.status !== 'SUBMITTED' && <button type="button" className="btn btn-primary" onClick={() => sign.mutate()} disabled={sign.isPending} data-testid="ax-signoff">{sign.isPending ? t('running') : t('ax.askSignoff')}</button>}</>;
  const chart = { categories: d.byWidth.map((w) => `${w.width} px`), series: [
    { name: t('ax.seriousPages'), colour: COLOUR.FAIL, values: d.byWidth.map((w) => w.serious), drill: d.byWidth.map((w) => `${BASE}?kind=AXE&width=${w.width}`) },
    { name: t('ax.minorPages'), colour: 'var(--erp-color-status-warning-solid)', values: d.byWidth.map((w) => w.moderate), drill: d.byWidth.map((w) => `${BASE}?kind=AXE&width=${w.width}&issue=ALL`) },
    { name: t('ax.overflowPages'), colour: COLOUR.OTHER, values: d.byWidth.map((w) => w.overflow), drill: d.byWidth.map((w) => `${BASE}?width=${w.width}`) },
  ] };
  const ran = d.devices.filter((v) => v.last);
  const devOk = d.devices.filter((v) => v.last?.result === 'PASS').length;
  const swept = Math.max(0, ...d.byWidth.map((w) => w.swept));
  const widths = d.byWidth.filter((w) => w.swept).length;
  const last = d.runs[0];
  const refuse = (e) => {
    e.preventDefault();
    if (!check(setError, { 'ax-refusal': refusal.trim().length < 5 ? t('ax.v.refusal') : null }, (k) => t('pa.v.summary', { n: k }))) return;
    decide.mutate([d.signoff.id, 'reject', refusal.trim()]);
  };
  return <section aria-labelledby="ax-h" className="tst-cls" data-testid="tst-a11y" data-verdict={verdict}>
    <PageHeader id="ax-h" title={t('ax.title')} subtitle={t('ax.subtitle')} actions={actions} menu={menu}
      status={<StatusBadge status={TONE[verdict]} label={t(`ax.verdict.${verdict}`, { n: n(V.blockerCount) })} variant="solid" />} />
    <p className="muted small" data-testid="ax-asof">{last ? t('ax.scope', { pages: n(swept), widths: n(widths), run: last.runNo, kind: t(`ax.kind.${last.kind}`), who: last.requestedBy ?? '—', at: dateTime(last.finishedAt ?? last.startedAt) }) : t('ax.scopeNone')}</p>
    {sign.error && <p role="alert" className="field-error" data-testid="ax-signoff-error">{t('ax.n.signFailed', { why: whyOf(sign.error) })}</p>}
    {notice && <p role="status" className="muted small" data-testid="ax-notice">{notice}</p>}
    {x.busy && <p className="muted small" role="status" data-testid="ax-exporting">{t('im.x.saving')}</p>}
    <ExportOutcome x={x} testid="ax-export-outcome" />
    {d.signoff && <div data-testid="ax-signoff-state" data-status={d.signoff.status}><p role="status" className="small">{t(`ax.signoff.${d.signoff.status}`, { who: d.signoff.requestedBy, at: dateTime(d.signoff.at) })}</p>
      {d.signoff.awaitingMe && !refusing && <div className="actions-row"><button type="button" className="btn btn-primary" onClick={() => decide.mutate([d.signoff.id, 'approve'])} disabled={decide.isPending} data-testid="ax-approve">{t('approve')}</button> <button type="button" className="btn" onClick={() => { setRefusing(true); setError(null); }} data-testid="ax-reject">{t('sx.reject')}</button></div>}
      {d.signoff.awaitingMe && refusing && <form className="form-grid" onSubmit={refuse} noValidate aria-label={t('ax.refuseWhy')} data-testid="ax-refuse-form">
        <FormErrors error={error} labels={{ 'ax-refusal': t('ax.refuseWhy') }} testid="ax-refuse-errors" />
        <Field name="ax-refusal" label={t('ax.refuseWhy')} hint={t('ax.refuseHint')} error={error}><textarea id="ax-refusal" name="ax-refusal" value={refusal} onChange={(e) => setRefusal(e.target.value)} rows={2} maxLength={500} required data-testid="ax-refusal" /></Field>
        <div className="actions-row"><button type="submit" className="btn btn-danger" disabled={decide.isPending} data-testid="ax-refuse-send">{t('ax.refuseSend')}</button><button type="button" className="btn" onClick={() => { setRefusing(false); setError(null); }}>{t('cancel')}</button></div>
      </form>}
      {d.signoff.awaitingMe && !refusing && <FormErrors error={error} testid="ax-decide-errors" />}
    </div>}
    {form && <ManualForm t={t} devices={d.devices} onClose={() => setForm(false)} onDone={(text) => { setForm(false); setNotice(text); refresh(); }} />}
    {!V.swept ? <div data-testid="ax-nodata"><EmptyState title={t('ax.none')} message={d.can.record ? t('ax.noneBody') : t('ax.noneViewer')} /></div> : <Card title={t('ax.byWidth')} testid="ax-chart"><Chart type="stacked" data={chart} title={t('ax.byWidth')} onDrill={(to) => navigateTo(to)} exportName="accessibility-by-width" /></Card>}
    <KpiRow testid="ax-tiles" label={t('ax.title')}>
      {/* nothing swept is not zero findings: the tiles say "not tested" until a sweep is recorded */}
      <KpiTile testid="ax-blockers" label={t('ax.blockers')} kind="risk" value={V.swept ? n(V.blockerCount) : t('ax.notTested')} tone={!V.swept ? 'neutral' : V.blockerCount ? 'error' : 'success'} to={`${BASE}?kind=AXE&issue=OPEN`}>{V.swept ? t('ax.blockersNote') : t('ax.notTestedNote')}</KpiTile>
      <KpiTile testid="ax-swept" label={t('ax.swept')} kind="count" value={V.swept ? n(swept) : t('ax.notTested')} tone={V.swept ? 'neutral' : 'warning'} to={`${BASE}#sweeps`}>{t('ax.sweptOf', { widths: n(widths) })}</KpiTile>
      <KpiTile testid="ax-devices" label={t('ax.devices')} kind="quality" value={ran.length ? `${n(devOk)} / ${n(ran.length)}` : t('ax.notRun')} tone={!ran.length ? 'warning' : devOk === ran.length ? 'success' : 'error'} to={`${BASE}#devices`}>{t('ax.devicesRun', { ran: n(ran.length), n: n(d.devices.length) })}</KpiTile>
      <KpiTile testid="ax-issues" label={t('ax.issues')} kind="count" value={n(d.issues.open)} tone={d.issues.open ? 'warning' : V.swept ? 'success' : 'neutral'} to={`${BASE}?issue=OPEN`}>{t('ax.issuesOf', { fixed: n(d.issues.fixed), retested: n(d.issues.retested) })}</KpiTile>
    </KpiRow>
    <CardGrid>
      <Card title={t('ax.sweeps')} testid="ax-sweeps"><span id="sweeps" />
        <ul className="lp-list">{d.sweeps.map((s) => <li key={s.width} data-testid="ax-sweep" data-width={s.width}><strong>{t('a11yValidation.px', { width: s.width ?? '' })}</strong> · {s.axe ? t('ax.sweepFacts', { run: s.axe.runNo, items: n(s.axe.items), serious: n(s.axe.serious) }) : t('ax.noAxe')}{s.axe ? <span className="muted"> · {dateTime(s.axe.finishedAt)}</span> : null}{s.responsive ? ` · ${t('ax.respFacts', { run: s.responsive.runNo, failed: n(s.responsive.failed) })}` : ''}</li>)}</ul>
      </Card>
      <Card title={t('ax.rules')} testid="ax-rules">
        {!d.rules.length ? <EmptyState compact title={V.swept ? t('ax.noRules') : t('ax.notTested')} message={V.swept ? t('ax.noRulesBody') : t('ax.notTestedNote')} /> : <ul className="lp-list small">{d.rules.map((r) => <li key={r.rule}><StatusBadge status={r.impact === 'serious' || r.impact === 'critical' ? 'REJECTED' : 'AT_RISK'} label={r.impact} size="sm" /> <code>{r.rule}</code> {r.help} · {t('ax.rulePages', { n: n(r.pages) })}</li>)}</ul>}
      </Card>
    </CardGrid>
    <Card title={t('ax.matrix')} subtitle={t('ax.matrixNote')} testid="ax-devices-card"><span id="devices" />
      <div className="table-scroll" role="region" aria-label={t('ax.matrix')} tabIndex={0}><table className="data-table" data-testid="ax-device-table">
        <thead><tr><th>{t('ax.device')}</th><th>{t('ax.browser')}</th><th>{t('ax.size')}</th><th>{t('ax.network')}</th><th>{t('ax.how')}</th><th>{t('ax.lastRun')}</th></tr></thead>
        <tbody>{d.devices.map((v) => <tr key={v.code} data-testid="ax-device" data-code={v.code} data-result={v.last?.result ?? 'NONE'}>
          <td data-label={t('ax.device')}><strong>{v.label}</strong><br /><span className="muted small">{v.os}{v.ramGb ? ` · ${v.ramGb} GB` : ''}{v.cpuSlowdown > 1 ? ` · CPU ÷${v.cpuSlowdown}` : ''}</span></td>
          <td data-label={t('ax.browser')}>{v.browser}</td><td data-label={t('ax.size')}>{v.width} × {v.height}</td><td data-label={t('ax.network')}>{t(`ax.net.${v.network}`)}</td>
          <td data-label={t('ax.how')}>{t(`ax.auto.${v.automation}`)}</td>
          <td data-label={t('ax.lastRun')}>{v.last ? <><StatusBadge status={TONE[v.last.result]} label={t(`st.${v.last.result}`)} size="sm" /> <span className="small">{v.last.runNo} · {t('ax.journeysOf', { n: n(v.last.items), failed: n(v.last.failed) })}<br /><span className="muted">{v.last.requestedBy}, {dateTime(v.last.finishedAt)}</span></span></> : <span className="muted small">{t('ax.notRun')}</span>}</td>
        </tr>)}</tbody>
        <tfoot className="sticky-total"><tr><th scope="row" colSpan={5}>{t('ax.devicesTotalRun', { n: n(d.devices.length), ran: n(ran.length), ok: n(devOk) })}</th><td /></tr></tfoot>
      </table></div>
    </Card>
    <Card title={t('ax.sr')} subtitle={t('ax.srNote')} testid="ax-sr">
      {!d.screenReader.length ? <EmptyState compact title={t('ax.noSr')} message={t('ax.noSrBody')} /> : <ul className="lp-list">{d.screenReader.map((s) => <li key={s.id} data-testid="ax-sr-row"><StatusBadge status={TONE[s.result]} label={t(`st.${s.result}`)} size="sm" /> {s.assistiveTech} · {s.journey} <span className="muted small">{s.requestedBy}, {dateTime(s.finishedAt)}</span></li>)}</ul>}
    </Card>
    {open && <ResultPanel t={t} id={open} can={d.can} onClose={() => go(BASE, { result: '' })} onChange={refresh} />}
    <Card title={t('ax.issuesTitle')} testid="ax-results">
      <SearchField id="ax-q" label={t('ax.searchLabel')} hint={t('ax.searchHint')} value={params.q} onSearch={(v) => set({ q: v })} t={t} testid="ax-search" />
      <ParamPanel label={t('params')} done={t('done')} count={[params.kind, params.width, params.issue].filter(Boolean).length} testid="ax-params">
        <Field name="ax-kind" label={t('ax.check')}><select name="ax-kind" value={params.kind} onChange={(e) => set({ kind: e.target.value })} data-testid="ax-f-kind"><option value="">{t('all')}</option>{['AXE', 'RESPONSIVE', 'DEVICE', 'SCREEN_READER'].map((k) => <option key={k} value={k}>{t(`ax.kind.${k}`)}</option>)}</select></Field>
        <Field name="ax-width" label={t('ax.width')}><select name="ax-width" value={params.width} onChange={(e) => set({ width: e.target.value })} data-testid="ax-f-width"><option value="">{t('all')}</option>{[360, 768, 1280, 1920].map((w) => <option key={w} value={w}>{t('a11yValidation.px2', { w: w ?? '' })}</option>)}</select></Field>
        <Field name="ax-issue" label={t('ax.issue')}><select name="ax-issue" value={params.issue} onChange={(e) => set({ issue: e.target.value })} data-testid="ax-f-issue"><option value="">{t('ax.active')}</option>{['OPEN', 'FIXED', 'RETESTED', 'ALL'].map((k) => <option key={k} value={k}>{t(`ax.is.${k}`)}</option>)}</select></Field>
      </ParamPanel>
      <div className="actions-row" data-testid="ax-filter-summary"><p className="muted small" role="status">{t('ax.showing', { n: n(d.results.total), filters: scope })}</p>
        {filtered && <button type="button" className="btn" onClick={() => set({ kind: '', width: '', issue: '', q: '' })} data-testid="ax-clear">{t('clear')}</button>}</div>
      {d.can.export && <p className="muted small" data-testid="ax-export-scope">{t('ax.x.scope')}</p>}
      {!d.results.rows.length ? <EmptyState compact title={filtered ? t('ax.noIssues') : V.swept ? t('ax.noOpen') : t('ax.notTested')} message={filtered ? t('ax.noIssuesBody') : V.swept ? t('ax.noOpenBody') : t('ax.notTestedNote')} /> : <>
        <div className="table-scroll" role="region" aria-label={t('ax.issuesTitle')} tabIndex={0}><table className="data-table" data-testid="ax-table">
          <thead><tr><th>{t('ax.pageOrJourney')}</th><th>{t('ax.check')}</th><th className="num">{t('ax.serious')}</th><th className="num">{t('ax.overflow')}</th><th>{t('ax.issue')}</th></tr></thead>
          <tbody>{d.results.rows.map((r) => <tr key={r.id} data-testid="ax-row" data-issue={r.issue} data-status={r.status}>
            <td data-label={t('ax.pageOrJourney')}><a href={`${BASE}?result=${r.id}`} aria-current={String(r.id) === open ? 'true' : undefined} onClick={(e) => { e.preventDefault(); go(BASE, { result: r.id }); }}>{r.route ?? r.journey}</a>{r.violations.length ? <><br /><span className="muted small">{r.violations.slice(0, 3).map((v) => v.rule).join(', ')}</span></> : null}</td>
            <td data-label={t('ax.check')}>{t(`ax.kind.${r.kind}`)}{r.width ? ` · ${r.width} px` : ''}<br /><span className="muted small">{r.runNo}</span></td>
            <td data-label={t('ax.serious')} className="num">{n(r.counts.critical + r.counts.serious)}</td>
            <td data-label={t('ax.overflow')} className="num">{r.overflowPx ? `${n(r.overflowPx)} px` : '—'}</td>
            <td data-label={t('ax.issue')}><StatusBadge status={ISSUE_TONE[r.issue]} label={t(`ax.is.${r.issue}`)} size="sm" /></td>
          </tr>)}</tbody>
          <tfoot className="sticky-total"><tr><th scope="row" colSpan={4}>{t('ax.total', { n: n(d.results.total) })}</th><td data-label={t('ax.issue')}>{t('ax.openN', { n: n(d.issues.open) })}</td></tr></tfoot>
        </table></div>
        <Pager page={d.results.page} pageSize={d.results.pageSize} total={d.results.total} onPage={(p) => set({ page: p })} t={t} testid="ax-pager" />
      </>}
    </Card>
  </section>;
}

/** A device journey or a screen-reader session run by hand: checked on Save, one draft key across the retries of one session. */
function ManualForm({ t, devices, onClose, onDone }) {
  const blank = { kind: 'SCREEN_READER', assistiveTech: 'NVDA', deviceCode: devices.find((v) => v.automation === 'MANUAL')?.code ?? '', journey: '', result: 'PASS', notes: '', language: 'en' };
  const [v, setV] = useState(blank);
  const [error, setError] = useState(null);
  const [key] = useState(() => globalThis.crypto.randomUUID());
  const m = useMutation({ mutationFn: () => post('/tst/a11y/manual', { kind: v.kind, journey: v.journey.trim(), result: v.result, language: v.language, ...(v.kind === 'SCREEN_READER' ? { assistiveTech: v.assistiveTech } : { deviceCode: v.deviceCode }), ...(v.notes.trim() ? { notes: v.notes.trim() } : {}) }, key),
    onSuccess: (r) => onDone(t('ax.n.recorded', { run: r.runNo, journey: v.journey.trim(), result: t(`st.${v.result}`) })),
    onError: (e) => setError({ form: t('ax.n.saveFailed', { why: whyOf(e) }), fields: Object.fromEntries(Object.entries({ journey: 'mf-j', notes: 'mf-n', deviceCode: 'mf-dev', assistiveTech: 'mf-at' }).filter(([k]) => e.fields?.[k]).map(([k, f]) => [f, e.fields[k]])), status: e.status ?? null }) });
  const save = (e) => {
    e.preventDefault();
    const problems = {
      'mf-j': v.journey.trim().length < 3 ? t('ax.v.journey') : null,
      'mf-dev': v.kind === 'DEVICE' && !v.deviceCode ? t('ax.v.device') : null,
      'mf-n': v.result === 'FAIL' && v.notes.trim().length < 10 ? t('ax.v.notes') : null,
    };
    if (!check(setError, problems, (k) => t('pa.v.summary', { n: k }))) return;
    setError(null); m.mutate();
  };
  const labels = { 'mf-j': t('ax.journey'), 'mf-dev': t('ax.device'), 'mf-n': t('ax.notes'), 'mf-at': t('ax.reader') };
  return <Card title={t('ax.record')} testid="ax-form">
    <form className="form-grid" onSubmit={save} noValidate aria-label={t('ax.record')}>
      <FormErrors error={error} labels={labels} testid="mf-errors" />
      <Field name="mf-kind" label={t('ax.check')}><select name="mf-kind" value={v.kind} onChange={(e) => setV({ ...v, kind: e.target.value })} data-testid="mf-kind">{['SCREEN_READER', 'DEVICE'].map((k) => <option key={k} value={k}>{t(`ax.kind.${k}`)}</option>)}</select></Field>
      {v.kind === 'SCREEN_READER'
        ? <Field name="mf-at" label={t('ax.reader')} error={error}><select name="mf-at" value={v.assistiveTech} onChange={(e) => setV({ ...v, assistiveTech: e.target.value })} data-testid="mf-at">{['NVDA', 'JAWS', 'VoiceOver', 'TalkBack', 'Narrator'].map((k) => <option key={k} value={k}>{k}</option>)}</select></Field>
        : <Field name="mf-dev" label={t('ax.device')} error={error}><select name="mf-dev" value={v.deviceCode} onChange={(e) => setV({ ...v, deviceCode: e.target.value })} data-testid="mf-device">{devices.map((x) => <option key={x.code} value={x.code}>{x.label}</option>)}</select></Field>}
      <Field name="mf-j" label={t('ax.journey')} hint={t('ax.journeyHint')} error={error}><input id="mf-j" name="mf-j" value={v.journey} onChange={(e) => setV({ ...v, journey: e.target.value })} required maxLength={120} data-testid="mf-journey" /></Field>
      <Field name="mf-lang" label={t('ax.language')}><select name="mf-lang" value={v.language} onChange={(e) => setV({ ...v, language: e.target.value })} data-testid="mf-lang">{['en', 'hi', 'te'].map((k) => <option key={k} value={k}>{t(`ax.lang.${k}`)}</option>)}</select></Field>
      <Field name="mf-r" label={t('ax.result')}><select name="mf-r" value={v.result} onChange={(e) => setV({ ...v, result: e.target.value })} data-testid="mf-result">{['PASS', 'FAIL'].map((k) => <option key={k} value={k}>{t(`st.${k}`)}</option>)}</select></Field>
      <Field name="mf-n" label={t('ax.notes')} hint={v.result === 'FAIL' ? t('ax.notesFail') : t('ax.notesHint')} error={error}><textarea id="mf-n" name="mf-n" value={v.notes} onChange={(e) => setV({ ...v, notes: e.target.value })} rows={3} maxLength={1000} required={v.result === 'FAIL'} data-testid="mf-notes" /></Field>
      <div className="actions-row"><button type="submit" className="btn btn-primary" disabled={m.isPending} data-testid="mf-save">{m.isPending ? t('running') : t('sx.save')}</button><button type="button" className="btn" onClick={onClose}>{t('cancel')}</button></div>
    </form>
  </Card>;
}

/** One result (`?result=`): what was found, who recorded it, its history; an open issue is marked fixed with a commit (checked on press). */
function ResultPanel({ t, id, can, onClose, onChange }) {
  const { dateTime } = useFormat();
  const cache = useQueryClient();
  const q = useQuery({ queryKey: ['tst', 'a11y', 'result', id], queryFn: () => read(`/tst/a11y/results/${id}`), retry: false });
  const [commit, setCommit] = useState('');
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const fix = useMutation({ mutationFn: () => post(`/tst/a11y/results/${id}/fix`, { fixedIn: commit.trim() }),
    onSuccess: (r) => { setError(null); setCommit(''); setNotice(t('ax.n.fixed', { page: r.route ?? r.journey, commit: r.fixedIn })); cache.invalidateQueries({ queryKey: ['tst', 'a11y'] }); onChange(); },
    onError: (e) => setError({ form: e.status === 409 ? t('ax.n.changed') : t('ax.n.saveFailed', { why: whyOf(e) }), fields: {}, status: e.status ?? null }) });
  if (q.isPending) return <Card title={t('ax.result')}><Skeleton label={t('ax.result')} rows={4} /></Card>;
  // a result named in the address that does not exist (or belongs to another company): said in words, with the way back
  if (q.error?.status === 404) return <Card title={t('ax.result')} testid="ax-panel"><Missing title={t('ax.m.result')} body={t('ax.m.resultBody')} back={t('ax.m.back')} onBack={onClose} /></Card>;
  if (q.error) return <Card title={t('ax.result')}><ErrorState error={q.error} onRetry={q.refetch} /></Card>;
  const x = q.data;
  const press = (e) => {
    e.preventDefault();
    if (!check(setError, { 'ax-commit': COMMIT.test(commit.trim()) ? null : t('sx.v.commit') }, (k) => t('pa.v.summary', { n: k }))) return;
    setNotice(null); fix.mutate();
  };
  return <Card title={x.route ?? x.journey} subtitle={`${t(`ax.kind.${x.kind}`)}${x.width ? ` · ${x.width} px` : ''} · ${x.runNo}`} testid="ax-panel" menu={<button type="button" className="btn btn-small" onClick={onClose} data-testid="ax-panel-close">{t('close')}</button>}>
    <p data-testid="ax-panel-issue" data-issue={x.issue}><StatusBadge status={ISSUE_TONE[x.issue]} label={t(`ax.is.${x.issue}`)} size="sm" /> {x.fixedIn ? t('ax.fixedIn', { commit: x.fixedIn, who: x.fixedBy }) : ''}{x.retestedAt ? ` · ${t('ax.retestedAt', { at: dateTime(x.retestedAt) })}` : ''}</p>
    <p className="muted small" data-testid="ax-panel-provenance">{t('ax.recordedBy', { run: x.runNo, who: x.testedBy ?? '—', at: dateTime(x.testedAt) })}{x.business ? '' : ` · ${t('ax.console')}`}</p>
    {notice && <p role="status" className="muted small" data-testid="ax-panel-notice">{notice}</p>}
    {x.violations.length > 0 && <ul className="lp-list small">{x.violations.map((v) => <li key={v.rule}><StatusBadge status={v.impact === 'serious' || v.impact === 'critical' ? 'REJECTED' : 'AT_RISK'} label={v.impact} size="sm" /> <code>{v.rule}</code> {v.help} ({v.nodes}){v.targets?.[0] ? <><br /><code className="muted">{v.targets[0]}</code></> : null}</li>)}</ul>}
    {x.overflowPx > 0 && <p>{t('ax.overflowBy', { px: x.overflowPx })}</p>}
    {x.steps && <ul className="lp-list small">{x.steps.map((s, i) => <li key={i}><StatusBadge status={TONE[s.result] ?? 'DRAFT'} label={t(`st.${s.result}`)} size="sm" /> {s.step}{s.note ? ` — ${s.note}` : ''}</li>)}</ul>}
    {x.notes && <p className="small">{x.notes}</p>}
    {x.issue === 'OPEN' && can.record && <form className="form-grid" onSubmit={press} noValidate aria-label={t('sx.markFixed')} data-testid="ax-fix-form">
      <FormErrors error={error} labels={{ 'ax-commit': t('sx.commit') }} testid="ax-fix-errors" action={error?.status === 409 ? <button type="button" className="btn" onClick={() => { setError(null); q.refetch(); onChange(); }} data-testid="ax-reload">{t('ax.n.reload')}</button> : null} />
      <Field name="ax-commit" label={t('sx.commit')} hint={t('ax.commitHint')} error={error}><input id="ax-commit" name="ax-commit" value={commit} onChange={(e) => setCommit(e.target.value)} required autoComplete="off" spellCheck={false} data-testid="ax-commit" /></Field>
      <div className="actions-row"><button type="submit" className="btn btn-primary" disabled={fix.isPending} data-testid="ax-fix">{fix.isPending ? t('running') : t('sx.markFixed')}</button></div>
    </form>}
    <h3 className="small">{t('ax.history')}</h3>
    <ul className="lp-list small" data-testid="ax-history">{x.history.map((h, i) => <li key={i}>{h.runNo}{h.width ? ` · ${h.width} px` : ''}: {t(`st.${h.status}`)}{h.serious ? ` · ${t('ax.seriousN', { n: h.serious })}` : ''}{h.overflowPx ? ` · ${h.overflowPx} px` : ''} <span className="muted">{dateTime(h.at)}</span></li>)}</ul>
  </Card>;
}
