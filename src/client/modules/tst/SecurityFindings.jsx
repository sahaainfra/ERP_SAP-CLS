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
import { Pager, ParamPanel, SearchField, download, go, post, qs, read } from './common.jsx';

// Part 30.05: Security Findings & Remediation (restricted; technical console, report pattern). The go-live verdict (BR-01) heads the page;
// the chart of findings by severity comes first, then the key figures, what blocks go-live, the latest scan of each kind, the DPDP and
// sensitive-path reviews, and the findings as a list (cards on a phone, parameters in a bottom sheet, a sticky total). A finding opens its
// panel: fix with the commit, the independent re-test, the risk decision through the director, its history.
const BASE = '/admin/security-findings';
const SEV = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'INFO'];
const STATUS = ['OPEN', 'FIXED', 'CLOSED', 'RISK_PENDING', 'ACCEPTED', 'FALSE_POSITIVE'];
const SOURCES = ['AUTHZ', 'SAST', 'SECRETS', 'DEPENDENCIES', 'DAST', 'PENTEST', 'MOBILE', 'REVIEW'];
const SEV_TONE = { CRITICAL: 'REJECTED', HIGH: 'REJECTED', MEDIUM: 'AT_RISK', LOW: 'SUBMITTED', INFO: 'DRAFT' };
const whyOf = (e) => e?.message ?? String(e);
const COMMIT = /^[0-9a-f]{7,40}$/;
const CWE = /^CWE-\d{1,5}$/;
const ST_TONE = { OPEN: 'REJECTED', FIXED: 'SUBMITTED', CLOSED: 'APPROVED', RISK_PENDING: 'SUBMITTED', ACCEPTED: 'AT_RISK', FALSE_POSITIVE: 'CANCELLED', PASS: 'APPROVED', GAP: 'REJECTED', NA: 'CANCELLED' };

export function SecurityFindings() {
  const t = useT('tst');
  const { number, dateTime } = useFormat();
  const search = useSearch();
  const cache = useQueryClient();
  usePageTitle(t('sx.title'));
  const params = { severity: search.get('severity') ?? '', status: search.get('status') ?? 'ACTIVE', source: search.get('source') ?? '', q: search.get('q') ?? '', page: search.get('page') ?? '' };
  const open = search.get('finding');
  const q = useQuery({ queryKey: ['tst', 'security', params], queryFn: () => read(`/tst/security${qs(params)}`), retry: false, placeholderData: (p) => p });
  const [form, setForm] = useState(null);
  const [notice, setNotice] = useState(null);
  const refresh = () => cache.invalidateQueries({ queryKey: ['tst', 'security'] });
  const scan = useMutation({ mutationFn: (kind) => post('/tst/security/scans', { kind }), onSuccess: refresh });
  const x = useExport();
  const n = (v) => (v == null ? '—' : number(String(v), { decimals: 0 }));
  const set = (patch) => go(BASE, { ...patch, page: patch.page ?? '' });

  if (q.error?.status === 403) return <NoPermission what={t('sx.noPermission')} permission="sct.finding.view" />;
  if (q.isPending) return <section><PageHeader title={t('sx.title')} /><Skeleton label={t('sx.title')} rows={8} /></section>;
  if (q.error) return <section><PageHeader title={t('sx.title')} /><ErrorState error={q.error} onRetry={q.refetch} /></section>;
  const d = q.data; const G = d.goLive;
  const filters = [params.severity && t(`sx.sev.${params.severity}`), params.status !== 'ACTIVE' && (params.status === 'BLOCKING' ? t('sx.blockingOnly') : t(`sx.st.${params.status}`)), params.source && t(`sx.src.${params.source}`), params.q && `"${params.q}"`].filter(Boolean);
  const scope = filters.length ? ` · ${filters.join(' · ')}` : '';
  const actions = <>{d.can.record && <button type="button" className="btn" onClick={() => { setNotice(null); setForm('finding'); }} data-testid="sx-record">{t('sx.record')}</button>}</>;
  // the file holds what the list shows: the same severity, status, source and search, every page of it
  const menu = [
    ...(d.can.scan ? ['AUTHZ', 'SAST', 'SECRETS'].map((k) => ({ label: t('sx.runScan', { kind: t(`sx.src.${k}`) }), testid: `sx-scan-${k}`, disabled: scan.isPending, onClick: () => scan.mutate(k) })) : []),
    ...(d.can.export ? ['xlsx', 'csv', 'pdf'].map((f) => ({ label: t('exportAs', { f: f.toUpperCase() }), testid: `sx-export-${f}`, disabled: x.busy,
      onClick: () => x.get(() => download('/tst/security/export', { severity: params.severity, status: params.status, source: params.source, q: params.q, format: f }, `security-findings.${f}`), t('sx.x.saved', { f: f.toUpperCase(), n: n(d.findings.total), filters: scope })) })) : []),
  ];
  const chart = { categories: d.bySeverity.map((s) => t(`sx.sev.${s.severity}`)), series: [
    { name: t('sx.open'), values: d.bySeverity.map((s) => s.open), colour: 'var(--erp-color-status-error-solid)', drill: d.bySeverity.map((s) => `${BASE}?severity=${s.severity}&status=ACTIVE`) },
    { name: t('sx.closed'), values: d.bySeverity.map((s) => s.closed), colour: 'var(--erp-color-status-success-solid)', drill: d.bySeverity.map((s) => `${BASE}?severity=${s.severity}&status=CLOSED`) },
  ] };
  const totalFindings = d.bySeverity.reduce((a, s) => a + s.total, 0);
  // nothing tested: no finding, no scan and no review is no data, never a clear go-live
  const untested = !totalFindings && !d.scans.length && d.reviews.unreviewed === d.controls.length;
  const latestScan = [...d.scans].sort((a, b) => String(b.finishedAt ?? '').localeCompare(String(a.finishedAt ?? '')))[0];
  return <section aria-labelledby="sx-h" className="tst-cls" data-testid="tst-security" data-golive={untested ? 'untested' : G.blocked ? 'blocked' : 'clear'}>
    <PageHeader id="sx-h" title={t('sx.title')} subtitle={t('sx.subtitle')} actions={actions} menu={menu}
      status={<StatusBadge status={untested ? 'DRAFT' : G.blocked ? 'REJECTED' : 'APPROVED'} label={untested ? t('sx.untested') : G.blocked ? t('sx.blocked', { c: n(G.critical), h: n(G.high) }) : t('sx.clear')} variant="solid" />} />
    <p className="muted small" data-testid="sx-restricted">{t('sx.restricted')}</p>
    <p className="muted small" data-testid="sx-asof">{t('sx.scope', { n: n(totalFindings), scans: latestScan ? t('sx.lastScan', { kind: t(`sx.src.${latestScan.kind}`), run: latestScan.runNo, at: dateTime(latestScan.finishedAt) }) : t('sx.noScanYet') })}</p>
    {scan.isPending && <p className="muted small" role="status" data-testid="sx-scanning">{t('sx.n.scanning', { kind: t(`sx.src.${scan.variables}`) })}</p>}
    {scan.error && <p className="field-error" role="alert" data-testid="sx-scan-error">{t('sx.n.scanFailed', { kind: t(`sx.src.${scan.variables}`), why: whyOf(scan.error) })}</p>}
    {x.busy && <p className="muted small" role="status" data-testid="sx-exporting">{t('im.x.saving')}</p>}
    <ExportOutcome x={x} testid="sx-export-outcome" />
    {notice && <p className="muted small" role="status" data-testid="sx-notice">{notice}</p>}
    {scan.data && <p role="status" className="small" data-testid="sx-scanned">{t('sx.scanned', { run: scan.data.runNo, kind: t(`sx.src.${scan.data.kind}`), checked: n(scan.data.checked), raised: n(scan.data.summary?.raised), reopened: n(scan.data.summary?.reopened) })}</p>}
    {form === 'finding' && <RecordFinding t={t} onClose={() => setForm(null)} onDone={(f) => { setForm(null); setNotice(t('sx.n.recorded', { no: f.findingNo })); refresh(); }} />}
    {untested ? <div data-testid="sx-nodata"><EmptyState title={t('sx.none')} message={d.can.scan ? t('sx.noneBody') : t('sx.noneViewer')} /></div> : <Card title={t('sx.bySeverity')} testid="sx-chart"><Chart type="stacked" data={chart} title={t('sx.bySeverity')} onDrill={(to) => navigateTo(to)} exportName="security-findings-by-severity" /></Card>}
    <KpiRow testid="sx-tiles" label={t('sx.title')}>
      <KpiTile testid="sx-critical" label={t('sx.criticalOpen')} kind="risk" value={untested ? t('sx.notTestedShort') : n(G.critical)} tone={untested ? 'warning' : G.critical ? 'error' : 'success'} to={`${BASE}?severity=CRITICAL&status=BLOCKING`} />
      <KpiTile testid="sx-high" label={t('sx.highOpen')} kind="risk" value={untested ? t('sx.notTestedShort') : n(G.high)} tone={untested ? 'warning' : G.high ? 'error' : 'success'} to={`${BASE}?severity=HIGH&status=BLOCKING`} />
      <KpiTile testid="sx-authz" label={t('sx.authz')} kind="quality" value={d.authzCoverage ? `${d.authzCoverage.pct}` : t('sx.noScanShort')} unit={d.authzCoverage ? '%' : undefined} tone={d.authzCoverage?.pct === 100 ? 'success' : 'warning'} to={`${BASE}?source=AUTHZ`}>{d.authzCoverage ? t('sx.authzOf', { routes: n(d.authzCoverage.routes), cases: n(d.authzCoverage.cases) }) : t('sx.notScanned')}</KpiTile>
      <KpiTile testid="sx-controls" label={t('sx.controls')} kind="count" value={`${n(d.controls.length - d.reviews.unreviewed)} / ${n(d.controls.length)}`} tone={d.reviews.gaps || d.reviews.unreviewed ? 'warning' : 'success'} to={`${BASE}#controls`}>{t('sx.controlsOf', { gaps: n(d.reviews.gaps) })}</KpiTile>
    </KpiRow>
    <CardGrid>
      <Card title={t('sx.blocking')} testid="sx-blocking">
        {!d.blocking.length ? <EmptyState compact title={t('sx.nothingBlocking')} message={t('sx.nothingBlockingBody')} /> : <ul className="lp-list">{d.blocking.map((f) => <li key={f.id} data-testid="sx-blocker"><a href={`${BASE}?finding=${f.id}`} onClick={(e) => { e.preventDefault(); go(BASE, { finding: f.id }); }}><StatusBadge status={SEV_TONE[f.severity]} label={t(`sx.sev.${f.severity}`)} size="sm" /> {f.findingNo} {f.title}</a> <span className="muted small">{t(`sx.st.${f.status}`)}</span></li>)}</ul>}
      </Card>
      <Card title={t('sx.scans')} testid="sx-scans">
        {!d.scans.length ? <EmptyState compact title={t('sx.noScans')} message={t('sx.noScansBody')} /> : <ul className="lp-list">{d.scans.map((s) => <li key={s.id} data-testid="sx-scan" data-kind={s.kind}><strong>{t(`sx.src.${s.kind}`)}</strong> {s.runNo} · {t('sx.scanFacts', { checked: n(s.checked), findings: n(s.findings) })} <span className="muted small">{dateTime(s.finishedAt)}</span></li>)}</ul>}
      </Card>
    </CardGrid>
    {open && <FindingPanel key={open} t={t} id={open} can={d.can} onClose={() => go(BASE, { finding: '' })} onChange={refresh} />}
    <Card title={t('sx.findings')} testid="sx-findings">
      <ParamPanel label={t('params')} done={t('done')} count={[params.severity, params.status !== 'ACTIVE' ? params.status : '', params.source, params.q].filter(Boolean).length} testid="sx-params">
        <Field name="sx-sev" label={t('sx.severity')}><select value={params.severity} onChange={(e) => set({ severity: e.target.value })} data-testid="sx-f-severity"><option value="">{t('all')}</option>{SEV.map((s) => <option key={s} value={s}>{t(`sx.sev.${s}`)}</option>)}</select></Field>
        <Field name="sx-status" label={t('status')}><select value={params.status} onChange={(e) => set({ status: e.target.value })} data-testid="sx-f-status"><option value="ACTIVE">{t('sx.active')}</option><option value="BLOCKING">{t('sx.blockingOnly')}</option>{STATUS.map((s) => <option key={s} value={s}>{t(`sx.st.${s}`)}</option>)}</select></Field>
        <Field name="sx-src" label={t('sx.source')}><select value={params.source} onChange={(e) => set({ source: e.target.value })} data-testid="sx-f-source"><option value="">{t('all')}</option>{SOURCES.map((s) => <option key={s} value={s}>{t(`sx.src.${s}`)}</option>)}</select></Field>
        <SearchField id="sx-q" label={t('sx.searchFinding')} value={params.q} onSearch={(v) => set({ q: v })} t={t} testid="sx-search" />
      </ParamPanel>
      <div className="actions-row" data-testid="sx-filter-summary"><p className="muted small" role="status">{t('sx.showing', { n: n(d.findings.total), filters: scope })}</p>
        {filters.length > 0 && <button type="button" className="btn" onClick={() => set({ severity: '', status: '', source: '', q: '' })} data-testid="sx-clear">{t('clear')}</button>}</div>
      {d.can.export && <p className="muted small" data-testid="sx-export-scope">{t('sx.x.scope')}</p>}
      {!d.findings.rows.length ? <EmptyState compact title={t('sx.noFindings')} message={t('sx.noFindingsBody')} /> : <>
        <div className="table-scroll" role="region" aria-label={t('sx.findings')} tabIndex={0}><table className="data-table" data-testid="sx-table">
          <thead><tr><th>{t('sx.finding')}</th><th>{t('sx.severity')}</th><th>{t('sx.source')}</th><th>{t('sx.endpoint')}</th><th>{t('status')}</th></tr></thead>
          <tbody>{d.findings.rows.map((f) => <tr key={f.id} data-testid="sx-row" data-severity={f.severity} data-status={f.status}>
            <td data-label={t('sx.finding')}><a href={`${BASE}?finding=${f.id}`} onClick={(e) => { e.preventDefault(); go(BASE, { finding: f.id }); }}>{f.findingNo}</a> {f.title}{f.awaitingMe && <><br /><StatusBadge status="SUBMITTED" label={t('sx.awaitingMe')} size="sm" /></>}</td>
            <td data-label={t('sx.severity')}><StatusBadge status={SEV_TONE[f.severity]} label={t(`sx.sev.${f.severity}`)} size="sm" /></td>
            <td data-label={t('sx.source')}>{t(`sx.src.${f.source}`)}</td>
            <td data-label={t('sx.endpoint')} className="small"><code>{f.endpoint ?? '—'}</code></td>
            <td data-label={t('status')}><StatusBadge status={ST_TONE[f.status]} label={t(`sx.st.${f.status}`)} size="sm" /></td>
          </tr>)}</tbody>
          <tfoot className="sticky-total"><tr><th scope="row" colSpan={4}>{t('sx.total', { n: n(d.findings.total) })}</th><td data-label={t('sx.blocking')}>{t('sx.blockingN', { n: n(G.critical + G.high) })}</td></tr></tfoot>
        </table></div>
        <Pager page={d.findings.page} pageSize={d.findings.pageSize} total={d.findings.total} onPage={(p) => set({ page: p })} t={t} testid="sx-pager" />
      </>}
    </Card>
    <Card title={t('sx.reviews')} subtitle={t('sx.reviewsNote')} testid="sx-controls-card"><span id="controls" />
      <div className="table-scroll" role="region" aria-label={t('sx.reviews')} tabIndex={0}><table className="data-table" data-testid="sx-control-table">
        <thead><tr><th>{t('sx.control')}</th><th>{t('sx.how')}</th><th>{t('status')}</th>{d.can.review && <th>{t('sx.review')}</th>}</tr></thead>
        <tbody>{d.controls.map((c) => <tr key={c.code} data-testid="sx-control" data-code={c.code} data-status={c.status ?? 'NONE'}>
          <td data-label={t('sx.control')}><strong>{c.code}</strong> {c.label}</td>
          <td data-label={t('sx.how')} className="small">{c.how}{c.evidence ? <><br /><em>{c.evidence}</em> <span className="muted">— {c.reviewedBy}, {dateTime(c.reviewedAt)}</span></> : null}</td>
          <td data-label={t('status')}>{c.status ? <StatusBadge status={ST_TONE[c.status]} label={t(`sx.rv.${c.status}`)} size="sm" /> : <span className="muted small">{t('sx.unreviewed')}</span>}</td>
          {d.can.review && <td data-label={t('sx.review')}><button type="button" className="btn btn-small" onClick={() => setForm(c.code)} data-testid={`sx-review-${c.code}`}>{t('sx.review')}</button></td>}
        </tr>)}</tbody>
        <tfoot className="sticky-total"><tr><th scope="row" colSpan={d.can.review ? 3 : 2}>{t('sx.controlsTotal', { n: n(d.controls.length), gaps: n(d.reviews.gaps), open: n(d.reviews.unreviewed) })}</th>{d.can.review ? <td /> : <td />}</tr></tfoot>
      </table></div>
      {form && form !== 'finding' && <ReviewForm key={form} t={t} control={d.controls.find((c) => c.code === form)} onClose={() => setForm(null)} onDone={(c, st) => { setForm(null); setNotice(t('sx.n.reviewed', { code: c, status: t(`sx.rv.${st}`) })); refresh(); }} />}
    </Card>
  </section>;
}

/** A finding of the penetration test, the mobile review or a review: checked on Save with a summary linked to each field; one draft key,
 * so a save retried after a lost answer records one finding; a finding already recorded is said and the values kept. */
function RecordFinding({ t, onClose, onDone }) {
  const tt = useT('tst');
  const [v, setV] = useState({ source: 'PENTEST', severity: 'HIGH', title: '', endpoint: '', cwe: '', description: '' });
  const [error, setError] = useState(null);
  const [key] = useState(() => globalThis.crypto.randomUUID());
  const m = useMutation({ mutationFn: () => post('/tst/security/findings', Object.fromEntries(Object.entries(v).map(([k, x]) => [k, x.trim()]).filter(([, x]) => x !== '')), key), onSuccess: onDone,
    onError: (e) => setError({ form: e.status === 409 ? t('sx.n.duplicate') : t('sx.n.saveFailed', { why: whyOf(e) }), fields: e.status === 409 ? { 'rf-title': t('sx.n.duplicateField') } : {}, status: e.status ?? null }) });
  const save = (e) => {
    e.preventDefault();
    if (!check(setError, { 'rf-title': v.title.trim().length < 5 ? t('sx.v.title') : null, 'rf-cwe': v.cwe.trim() && !CWE.test(v.cwe.trim()) ? t('sx.v.cwe') : null }, (k) => t('pa.v.summary', { n: k }))) return;
    setError(null); m.mutate();
  };
  const set = (k) => (e) => setV({ ...v, [k]: e.target.value });
  return <Card title={t('sx.record')} testid="sx-record-form">
    <form className="form-grid" onSubmit={save} noValidate aria-label={t('sx.record')}>
      <FormErrors error={error} labels={{ 'rf-title': t('sx.titleField'), 'rf-cwe': tt('securityFindings.cwe') }} testid="rf-errors" />
      <Field name="rf-src" label={t('sx.source')}><select id="rf-src" name="rf-src" value={v.source} onChange={set('source')} data-testid="rf-source">{['PENTEST', 'MOBILE', 'REVIEW'].map((s) => <option key={s} value={s}>{t(`sx.src.${s}`)}</option>)}</select></Field>
      <Field name="rf-sev" label={t('sx.severity')}><select id="rf-sev" name="rf-sev" value={v.severity} onChange={set('severity')} data-testid="rf-severity">{SEV.map((s) => <option key={s} value={s}>{t(`sx.sev.${s}`)}</option>)}</select></Field>
      <Field name="rf-title" label={t('sx.titleField')} error={error}><input id="rf-title" name="rf-title" value={v.title} onChange={set('title')} required maxLength={300} data-testid="rf-title" /></Field>
      <Field name="rf-ep" label={t('sx.endpoint')}><input id="rf-ep" name="rf-ep" value={v.endpoint} onChange={set('endpoint')} maxLength={300} data-testid="rf-endpoint" /></Field>
      <Field name="rf-cwe" label={tt('securityFindings.cwe')} hint={t('sx.cweHint')} error={error}><input id="rf-cwe" name="rf-cwe" value={v.cwe} onChange={set('cwe')} placeholder={tt('securityFindings.cwe639')} data-testid="rf-cwe" /></Field>
      <Field name="rf-desc" label={t('sx.description')}><textarea id="rf-desc" name="rf-desc" value={v.description} onChange={set('description')} rows={3} maxLength={4000} data-testid="rf-description" /></Field>
      <div className="actions-row"><button type="submit" className="btn btn-primary" disabled={m.isPending} data-testid="rf-save">{m.isPending ? t('saving') : t('sx.save')}</button><button type="button" className="btn" onClick={onClose}>{t('cancel')}</button></div>
    </form>
  </Card>;
}

/** A control of the DPDP checklist or a sensitive path reviewed: the evidence is checked on Save; a gap names the severity of its finding. */
function ReviewForm({ t, control, onClose, onDone }) {
  const [v, setV] = useState({ status: 'PASS', evidence: '', severity: 'MEDIUM' });
  const [error, setError] = useState(null);
  const [key] = useState(() => globalThis.crypto.randomUUID());
  const m = useMutation({ mutationFn: () => post('/tst/security/reviews', { controlCode: control.code, status: v.status, evidence: v.evidence.trim(), ...(v.status === 'GAP' ? { severity: v.severity } : {}) }, key),
    onSuccess: () => onDone(control.code, v.status), onError: (e) => setError({ form: t('sx.n.saveFailed', { why: whyOf(e) }), fields: {}, status: e.status ?? null }) });
  const save = (e) => {
    e.preventDefault();
    if (!check(setError, { 'rv-ev': v.evidence.trim().length < 10 ? t('sx.v.evidence') : null }, (k) => t('pa.v.summary', { n: k }))) return;
    setError(null); m.mutate();
  };
  return <form className="form-grid" onSubmit={save} noValidate aria-label={`${t('sx.review')} ${control.code}`} data-testid="sx-review-form">
    <p><strong>{control.code}</strong> {control.label}</p>
    <FormErrors error={error} labels={{ 'rv-ev': t('sx.evidence') }} testid="rv-errors" />
    <Field name="rv-status" label={t('status')}><select id="rv-status" name="rv-status" value={v.status} onChange={(e) => setV({ ...v, status: e.target.value })} data-testid="rv-status">{['PASS', 'GAP', 'NA'].map((s) => <option key={s} value={s}>{t(`sx.rv.${s}`)}</option>)}</select></Field>
    {v.status === 'GAP' && <Field name="rv-sev" label={t('sx.gapSeverity')}><select id="rv-sev" name="rv-sev" value={v.severity} onChange={(e) => setV({ ...v, severity: e.target.value })} data-testid="rv-severity">{SEV.map((s) => <option key={s} value={s}>{t(`sx.sev.${s}`)}</option>)}</select></Field>}
    <Field name="rv-ev" label={t('sx.evidence')} hint={t('sx.evidenceHint')} error={error}><textarea id="rv-ev" name="rv-ev" value={v.evidence} onChange={(e) => setV({ ...v, evidence: e.target.value })} rows={3} required maxLength={2000} data-testid="rv-evidence" /></Field>
    <div className="actions-row"><button type="submit" className="btn btn-primary" disabled={m.isPending} data-testid="rv-save">{m.isPending ? t('saving') : t('sx.save')}</button><button type="button" className="btn" onClick={onClose}>{t('cancel')}</button></div>
  </form>;
}

const today = () => new Date().toISOString().slice(0, 10);

/** A finding's panel: fix with its commit, the independent re-test, the risk decision asked of the director and the director's answer, each
 * checked before it is sent and said when it is done; a finding that does not exist is said in words. */
function FindingPanel({ t, id, can, onClose, onChange }) {
  const { dateTime } = useFormat();
  const cache = useQueryClient();
  const q = useQuery({ queryKey: ['tst', 'security', 'finding', id], queryFn: () => read(`/tst/security/findings/${id}`), retry: false });
  const [v, setV] = useState({ fixedIn: '', note: '', decision: null, reason: '', until: '', refusal: '' });
  const [error, setError] = useState(null);
  const [refusing, setRefusing] = useState(false);
  const [notice, setNotice] = useState(null);
  const done = (text) => { setError(null); setRefusing(false); setNotice(text); setV({ fixedIn: '', note: '', decision: null, reason: '', until: '', refusal: '' }); cache.invalidateQueries({ queryKey: ['tst', 'security'] }); onChange(); };
  const act = useMutation({ mutationFn: ({ path, body }) => post(`/tst/security/${path}`, body), onSuccess: (_r, x) => done(x.text),
    onError: (e) => setError({ form: e.status === 409 ? t('sx.n.changed') : t('sx.n.actFailed', { why: whyOf(e) }), fields: {}, status: e.status ?? null }) });
  if (q.isPending) return <Card title={t('sx.finding')}><Skeleton label={t('sx.finding')} rows={4} /></Card>;
  if (q.error?.status === 404) return <Card title={t('sx.finding')} testid="sx-panel"><Missing title={t('sx.m.finding')} body={t('sx.m.findingBody')} back={t('sx.m.back')} onBack={onClose} /></Card>;
  if (q.error) return <Card title={t('sx.finding')}><ErrorState error={q.error} onRetry={q.refetch} /></Card>;
  const f = q.data;
  const decision = v.decision ?? (f.severity === 'CRITICAL' ? 'FALSE_POSITIVE' : 'ACCEPT');
  const labels = { 'fx-commit': t('sx.commit'), 'rt-note': t('sx.retestNote'), 'rk-r': t('sx.reason'), 'rk-u': t('sx.until'), 'dc-r': t('sx.refuseWhy') };
  const summary = (k) => t('pa.v.summary', { n: k });
  const fix = (e) => {
    e.preventDefault();
    if (!check(setError, { 'fx-commit': COMMIT.test(v.fixedIn.trim()) ? null : t('sx.v.commit') }, summary)) return;
    act.mutate({ path: `findings/${f.id}/fix`, body: { fixedIn: v.fixedIn.trim(), ...(v.note.trim() ? { note: v.note.trim() } : {}) }, text: t('sx.n.fixed', { no: f.findingNo, commit: v.fixedIn.trim() }) });
  };
  const retest = (result) => {
    if (!check(setError, { 'rt-note': v.note.trim().length < 5 ? t('sx.v.retest') : null }, summary)) return;
    act.mutate({ path: `findings/${f.id}/retest`, body: { result, note: v.note.trim() }, text: t(result === 'PASS' ? 'sx.n.closed' : 'sx.n.reopened', { no: f.findingNo }) });
  };
  const ask = (e) => {
    e.preventDefault();
    const accept = decision === 'ACCEPT';
    if (!check(setError, { 'rk-r': v.reason.trim().length < 5 ? t('sx.v.reason') : null, 'rk-u': accept && !v.until ? t('sx.v.until') : accept && v.until < today() ? t('sx.v.untilPast') : null }, summary)) return;
    act.mutate({ path: `findings/${f.id}/risk`, body: { decision, reason: v.reason.trim(), ...(accept ? { until: v.until } : {}) }, text: t('sx.n.asked', { no: f.findingNo }) });
  };
  const refuse = (e) => {
    e.preventDefault();
    if (!check(setError, { 'dc-r': v.refusal.trim().length < 5 ? t('sx.v.refusal') : null }, summary)) return;
    act.mutate({ path: `risk-requests/${f.request.id}/act`, body: { action: 'reject', comment: v.refusal.trim() }, text: t('sx.n.refused', { no: f.findingNo }) });
  };
  return <Card title={`${f.findingNo} ${f.title}`} subtitle={`${t(`sx.sev.${f.severity}`)} · ${t(`sx.src.${f.source}`)} · ${t(`sx.st.${f.status}`)}`} testid="sx-panel" menu={<button type="button" className="btn btn-small" onClick={onClose} data-testid="sx-panel-close">{t('close')}</button>}>
    <div data-testid="sx-panel-status" data-status={f.status}>
      {f.description && <p>{f.description}</p>}
      <p className="small">{f.endpoint && <><code>{f.endpoint}</code> · </>}{f.cwe ? `${f.cwe} · ` : ''}{t('sx.reportedBy', { who: f.reportedBy, at: dateTime(f.reportedAt) })}</p>
      {f.fixedIn && <p className="small">{t('sx.fixedIn', { commit: f.fixedIn, who: f.fixedBy })}</p>}
      {f.retestedBy && <p className="small">{t('sx.retested', { who: f.retestedBy, at: dateTime(f.retestedAt) })}: {f.retestNote}</p>}
    </div>
    {notice && <p className="muted small" role="status" data-testid="sx-panel-notice">{notice}</p>}
    <FormErrors error={error} labels={labels} testid="sx-panel-errors" action={error?.status === 409 ? <button type="button" className="btn" onClick={() => { setError(null); q.refetch(); onChange(); }} data-testid="sx-reload">{t('sx.n.reload')}</button> : null} />
    {f.status === 'OPEN' && can.manage && <form className="form-grid" onSubmit={fix} noValidate aria-label={t('sx.markFixed')} data-testid="sx-fix-form">
      <Field name="fx-commit" label={t('sx.commit')} hint={t('sx.commitHint')} error={error}><input id="fx-commit" name="fx-commit" value={v.fixedIn} onChange={(e) => setV({ ...v, fixedIn: e.target.value })} required autoComplete="off" spellCheck={false} data-testid="fx-commit" /></Field>
      <div className="actions-row"><button type="submit" className="btn btn-primary" disabled={act.isPending} data-testid="fx-save">{t('sx.markFixed')}</button></div>
    </form>}
    {f.status === 'FIXED' && can.retest && <form className="form-grid" onSubmit={(e) => e.preventDefault()} noValidate aria-label={t('sx.retestNote')} data-testid="sx-retest-form">
      <Field name="rt-note" label={t('sx.retestNote')} hint={t('sx.retestHint')} error={error}><textarea id="rt-note" name="rt-note" value={v.note} onChange={(e) => setV({ ...v, note: e.target.value })} rows={2} required maxLength={1000} data-testid="rt-note" /></Field>
      <div className="actions-row"><button type="button" className="btn btn-primary" disabled={act.isPending} onClick={() => retest('PASS')} data-testid="rt-pass">{t('sx.retestPass')}</button><button type="button" className="btn btn-danger" disabled={act.isPending} onClick={() => retest('FAIL')} data-testid="rt-fail">{t('sx.retestFail')}</button></div>
    </form>}
    {f.status === 'OPEN' && can.manage && <form className="form-grid" onSubmit={ask} noValidate aria-label={t('sx.askDirector')} data-testid="sx-risk-form">
      <Field name="rk-d" label={t('sx.decision')} hint={f.severity === 'CRITICAL' ? t('sx.criticalNoAccept') : undefined}><select id="rk-d" name="rk-d" value={decision} onChange={(e) => setV({ ...v, decision: e.target.value })} data-testid="rk-decision">{f.severity !== 'CRITICAL' && <option value="ACCEPT">{t('sx.accept')}</option>}<option value="FALSE_POSITIVE">{t('sx.falsePositive')}</option></select></Field>
      {decision === 'ACCEPT' && <Field name="rk-u" label={t('sx.until')} error={error}><input id="rk-u" name="rk-u" type="date" min={today()} value={v.until} onChange={(e) => setV({ ...v, until: e.target.value })} required data-testid="rk-until" /></Field>}
      <Field name="rk-r" label={t('sx.reason')} error={error}><textarea id="rk-r" name="rk-r" value={v.reason} onChange={(e) => setV({ ...v, reason: e.target.value })} rows={2} required maxLength={500} data-testid="rk-reason" /></Field>
      <div className="actions-row"><button type="submit" className="btn" disabled={act.isPending} data-testid="rk-ask">{t('sx.askDirector')}</button></div>
    </form>}
    {f.request?.awaitingMe && <div data-testid="sx-decide">
      <div className="actions-row">
        <button type="button" className="btn btn-primary" disabled={act.isPending} onClick={() => act.mutate({ path: `risk-requests/${f.request.id}/act`, body: { action: 'approve' }, text: t('sx.n.approved', { no: f.findingNo }) })} data-testid="sx-approve">{t('approve')}</button>
        <button type="button" className="btn btn-danger" onClick={() => setRefusing(true)} data-testid="sx-reject">{t('sx.reject')}</button>
      </div>
      {refusing && <form className="form-grid" onSubmit={refuse} noValidate aria-label={t('sx.refuseWhy')} data-testid="sx-refuse-form">
        <Field name="dc-r" label={t('sx.refuseWhy')} error={error}><textarea id="dc-r" name="dc-r" value={v.refusal} onChange={(e) => setV({ ...v, refusal: e.target.value })} rows={2} required maxLength={500} placeholder={t('sx.rejected')} data-testid="dc-reason" /></Field>
        <div className="actions-row"><button type="submit" className="btn btn-danger" disabled={act.isPending} data-testid="dc-send">{t('sx.reject')}</button><button type="button" className="btn" onClick={() => setRefusing(false)}>{t('cancel')}</button></div>
      </form>}
    </div>}
    <h3 className="small">{t('sx.history')}</h3>
    <ul className="lp-list small" data-testid="sx-history">{f.history.map((h, i) => <li key={i}>{h.action} — {h.actor}, {dateTime(h.at)}</li>)}</ul>
  </Card>;
}
