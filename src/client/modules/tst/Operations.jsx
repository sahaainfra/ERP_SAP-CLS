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
import { COLOUR, Pager, ParamPanel, PillTabs, download, go, post, qs, read } from './common.jsx';

// Part 30.08: Operations Runbooks & Environment Inventory (analytical report). The scope of the page heads it; the chart of the last twelve
// weeks' deployments by environment and outcome comes first, then the key figures (parity, the last production deploy, the zero-downtime
// rehearsal, runbooks approved, open pages), and three tabs: environments and deployments (each with its pipeline run, commit, who and when;
// a filter summary; cards on a phone, parameters in a bottom sheet, sticky total), runbooks (synced from the repository, submitted by DevOps,
// approved by the system administrator, opened by `?runbook=`), and on call (who is on shift now, the rota, the pages with acknowledgement).
const BASE = '/admin/operations-runbooks';
const ENVS = ['production', 'staging', 'test', 'sandbox', 'dev'];
const DEP_TONE = { SUCCEEDED: 'APPROVED', FAILED: 'REJECTED', ROLLED_BACK: 'AT_RISK' };
const RB_TONE = { APPROVED: 'APPROVED', SUBMITTED: 'SUBMITTED', DRAFT: 'DRAFT', REJECTED: 'REJECTED', SUPERSEDED: 'CANCELLED', NOT_SYNCED: 'DRAFT' };
const PG_TONE = { SENT: 'SUBMITTED', ACKNOWLEDGED: 'APPROVED', ESCALATED: 'AT_RISK', UNCOVERED: 'REJECTED' };
const whyOf = (e) => e?.message ?? String(e);

export function Operations() {
  const t = useT('tst');
  const { number, dateTime } = useFormat();
  const search = useSearch();
  const cache = useQueryClient();
  usePageTitle(t('op.title'));
  const tab = ['runbooks', 'oncall'].includes(search.get('tab')) ? search.get('tab') : 'environments';
  const params = { environment: search.get('environment') ?? '', kind: search.get('kind') ?? '', status: search.get('status') ?? '', page: search.get('page') ?? '' };
  const q = useQuery({ queryKey: ['tst', 'ops', params], queryFn: () => read(`/tst/ops${qs(params)}`), retry: false, placeholderData: (p) => p });
  const refresh = () => cache.invalidateQueries({ queryKey: ['tst', 'ops'] });
  const sync = useMutation({ mutationFn: () => post('/tst/ops/runbooks/sync'), onSuccess: refresh });
  const x = useExport();
  const n = (v) => (v == null ? '—' : number(String(v), { decimals: 0 }));
  const set = (patch) => go(BASE, { tab: tab === 'environments' ? '' : tab, ...params, ...patch, page: patch.page ?? '' });

  if (q.error?.status === 403) return <NoPermission what={t('op.noPermission')} permission="ops.runbook.view" />;
  if (q.isPending) return <section><PageHeader title={t('op.title')} /><Skeleton label={t('op.title')} rows={8} /></section>;
  if (q.error) return <section><PageHeader title={t('op.title')} /><ErrorState error={q.error} onRetry={q.refetch} /></section>;
  const d = q.data; const prod = d.environments.find((e) => e.code === 'production'); const R = d.lastRehearsal;
  const filters = [params.environment && t(`op.env.${params.environment}`), params.kind && t(`op.kd.${params.kind}`), params.status && t(`op.st.${params.status}`)].filter(Boolean);
  const scope = filters.length ? ` · ${filters.join(' · ')}` : '';
  const actions = d.can.manage ? <button type="button" className="btn" onClick={() => sync.mutate()} disabled={sync.isPending} data-testid="op-sync">{sync.isPending ? t('running') : t('op.sync')}</button> : null;
  // the file holds the deployments of the list: the same environment, kind and outcome, every page of it
  const menu = d.can.export ? ['xlsx', 'csv', 'pdf'].map((f) => ({ label: t('exportAs', { f: f.toUpperCase() }), testid: `op-export-${f}`, disabled: x.busy,
    onClick: () => x.get(() => download('/tst/ops/export', { environment: params.environment, kind: params.kind, status: params.status, format: f }, `deployments.${f}`), t('op.x.saved', { f: f.toUpperCase(), n: n(d.deployments.total), filters: scope })) })) : [];
  const chart = { categories: d.byEnv.map((e) => t(`op.env.${e.code}`)), series: [
    { name: t('op.st.SUCCEEDED'), colour: COLOUR.PASS, values: d.byEnv.map((e) => e.succeeded), drill: d.byEnv.map((e) => `${BASE}?environment=${e.code}&status=SUCCEEDED`) },
    { name: t('op.st.ROLLED_BACK'), colour: 'var(--erp-color-status-warning-solid)', values: d.byEnv.map((e) => e.rolledBack), drill: d.byEnv.map((e) => `${BASE}?environment=${e.code}&status=ROLLED_BACK`) },
    { name: t('op.st.FAILED'), colour: COLOUR.FAIL, values: d.byEnv.map((e) => e.failed), drill: d.byEnv.map((e) => `${BASE}?environment=${e.code}&status=FAILED`) },
  ] };
  const tabs = [['environments', t('op.tabEnv')], ['runbooks', t('op.tabRunbooks')], ['oncall', t('op.tabOncall')]];
  const latest = d.environments.map((e) => e.last).filter(Boolean).sort((a, b) => (a.finishedAt < b.finishedAt ? 1 : -1))[0];
  return <section aria-labelledby="op-h" className="tst-cls" data-testid="tst-ops" data-tab={tab}>
    <PageHeader id="op-h" title={t('op.title')} subtitle={t('op.subtitle')} actions={actions} menu={menu}
      status={<StatusBadge status={d.parity.ok ? 'APPROVED' : 'REJECTED'} label={d.parity.ok ? t('op.parityOk') : t('op.parityDrift', { n: n(d.parity.problems.length) })} variant="solid" />} />
    <p className="muted small" data-testid="op-asof">{latest ? t('op.scope', { no: latest.deployNo, env: t(`op.env.${latest.environment}`), at: dateTime(latest.finishedAt), keys: n(d.parity.keys) }) : t('op.scopeNone', { keys: n(d.parity.keys) })}</p>
    {sync.error && <p role="alert" className="field-error" data-testid="op-sync-error">{t('op.n.syncFailed', { why: whyOf(sync.error) })}</p>}
    {sync.data && <p role="status" className="small" data-testid="op-synced">{t('op.synced', { files: n(sync.data.files), drafts: n(sync.data.drafts) })}</p>}
    {x.busy && <p className="muted small" role="status" data-testid="op-exporting">{t('im.x.saving')}</p>}
    <ExportOutcome x={x} testid="op-export-outcome" />
    <Card title={t('op.byEnv')} subtitle={t('op.byEnvPeriod')} testid="op-chart"><Chart type="stacked" data={chart} title={t('op.byEnv')} onDrill={(to) => navigateTo(to)} exportName="deployments-by-environment" /></Card>
    <KpiRow testid="op-tiles" label={t('op.title')}>
      <KpiTile testid="op-prod" label={t('op.prodBuild')} kind="count" value={prod?.activeBuild ?? t('op.none')} to={`${BASE}?environment=production`}>{prod?.lastDeployAt ? t('op.deployedAt', { at: dateTime(prod.lastDeployAt), slot: prod.activeSlot ?? '—' }) : t('op.notDeployed')}</KpiTile>
      <KpiTile testid="op-rehearsal" label={t('op.rehearsal')} kind="quality" value={R ? t(`op.st.${R.status}`) : t('op.notRun')} tone={R?.status === 'SUCCEEDED' ? 'success' : R ? 'error' : 'warning'} to={`${BASE}?kind=REHEARSAL`}>{R ? `${t('op.rehearsalOf', { requests: n(R.requests), failed: n(R.failedRequests) })} · ${dateTime(R.finishedAt)}` : t('op.noRehearsal')}</KpiTile>
      <KpiTile testid="op-runbooks" label={t('op.runbooksApproved')} kind="quality" value={`${n(d.runbooksApproved)} / ${n(d.runbooks.length)}`} tone={d.runbooksApproved === d.runbooks.length ? 'success' : 'warning'} to={`${BASE}?tab=runbooks`} />
      <KpiTile testid="op-pages" label={t('op.openPages')} kind="risk" value={n(d.oncall.openPages)} tone={d.oncall.openPages ? 'error' : d.oncall.now.L2 ? 'success' : 'warning'} to={`${BASE}?tab=oncall`}>{t('op.onNow', { l2: d.oncall.now.L2 ?? t('op.nobody') })}</KpiTile>
    </KpiRow>
    <PillTabs label={t('op.title')} tabs={tabs} value={tab} onChange={(k) => go(BASE, { tab: k === 'environments' ? '' : k, runbook: '' })} testid="op-tabs" prefix="op" />
    <div id="op-panel" role="tabpanel" aria-labelledby={`op-tab-${tab}`}>
      {tab === 'environments' && <EnvTab t={t} d={d} params={params} set={set} n={n} filters={filters} scope={scope} />}
      {tab === 'runbooks' && <RunbooksTab t={t} d={d} refresh={refresh} open={search.get('runbook')} />}
      {tab === 'oncall' && <OncallTab t={t} d={d} refresh={refresh} />}
    </div>
  </section>;
}

function EnvTab({ t, d, params, set, n, filters, scope }) {
  const { dateTime } = useFormat();
  return <>
    <Card title={t('op.inventory')} subtitle={t('op.inventoryNote')} testid="op-envs">
      <div className="table-scroll" role="region" aria-label={t('op.inventory')} tabIndex={0}><table className="data-table" data-testid="op-env-table">
        <thead><tr><th>{t('op.environment')}</th><th>{t('op.activeBuild')}</th><th>{t('op.parity')}</th><th>{t('op.lastDeploy')}</th></tr></thead>
        <tbody>{d.environments.map((e) => <tr key={e.code} data-testid="op-env" data-code={e.code} data-parity={e.parity}>
          <td data-label={t('op.environment')}><strong>{t(`op.env.${e.code}`)}</strong>{e.url ? <><br /><span className="muted small">{e.url}</span></> : null}</td>
          <td data-label={t('op.activeBuild')}>{e.activeBuild ?? '—'}{e.activeSlot ? <span className="muted small"> · {e.activeSlot}</span> : null}</td>
          <td data-label={t('op.parity')}><StatusBadge status={e.parity === 'OK' ? 'APPROVED' : 'REJECTED'} label={t(`op.par.${e.parity}`)} size="sm" />{e.parityProblems.length ? <><br /><span className="small">{e.parityProblems[0]}</span></> : null}</td>
          <td data-label={t('op.lastDeploy')}>{e.last ? <><StatusBadge status={DEP_TONE[e.last.status]} label={t(`op.st.${e.last.status}`)} size="sm" /> <span className="small">{e.last.deployNo} · {dateTime(e.last.finishedAt)}</span></> : <span className="muted small">{t('op.notDeployed')}</span>}</td>
        </tr>)}</tbody>
        <tfoot className="sticky-total"><tr><th scope="row" colSpan={3}>{t('op.envTotal', { n: n(d.environments.length), keys: n(d.parity.keys) })}</th><td>{d.parity.ok ? t('op.parityOk') : t('op.parityDrift', { n: n(d.parity.problems.length) })}</td></tr></tfoot>
      </table></div>
    </Card>
    <Card title={t('op.deployments')} testid="op-deployments">
      <ParamPanel label={t('params')} done={t('done')} count={filters.length} testid="op-params">
        <Field name="op-env" label={t('op.environment')}><select name="op-env" value={params.environment} onChange={(e) => set({ environment: e.target.value })} data-testid="op-f-env"><option value="">{t('all')}</option>{ENVS.map((e) => <option key={e} value={e}>{t(`op.env.${e}`)}</option>)}</select></Field>
        <Field name="op-kind" label={t('op.kind')}><select name="op-kind" value={params.kind} onChange={(e) => set({ kind: e.target.value })} data-testid="op-f-kind"><option value="">{t('all')}</option>{['DEPLOY', 'ROLLBACK', 'REHEARSAL'].map((k) => <option key={k} value={k}>{t(`op.kd.${k}`)}</option>)}</select></Field>
        <Field name="op-status" label={t('status')}><select name="op-status" value={params.status} onChange={(e) => set({ status: e.target.value })} data-testid="op-f-status"><option value="">{t('all')}</option>{['SUCCEEDED', 'FAILED', 'ROLLED_BACK'].map((k) => <option key={k} value={k}>{t(`op.st.${k}`)}</option>)}</select></Field>
      </ParamPanel>
      <div className="actions-row" data-testid="op-filter-summary"><p className="muted small" role="status">{t('op.showing', { n: n(d.deployments.total), filters: scope })}</p>
        {filters.length > 0 && <button type="button" className="btn" onClick={() => set({ environment: '', kind: '', status: '' })} data-testid="op-clear">{t('clear')}</button>}</div>
      {d.can.export && <p className="muted small" data-testid="op-export-scope">{t('op.x.scope')}</p>}
      {!d.deployments.rows.length ? (filters.length ? <EmptyState compact title={t('op.noMatch')} message={t('op.noMatchBody')} /> : <EmptyState compact title={t('op.noDeployments')} message={t('op.noDeploymentsBody')} />) : <>
        <div className="table-scroll" role="region" aria-label={t('op.deployments')} tabIndex={0}><table className="data-table" data-testid="op-dep-table">
          <thead><tr><th>{t('op.deployment')}</th><th>{t('op.environment')}</th><th>{t('op.build')}</th><th className="num">{t('op.duration')}</th><th>{t('status')}</th></tr></thead>
          <tbody>{d.deployments.rows.map((r) => <tr key={r.id} data-testid="op-dep" data-kind={r.kind} data-status={r.status}>
            <td data-label={t('op.deployment')}>{r.deployNo} · {t(`op.kd.${r.kind}`)}<br /><span className="muted small">{t('op.deployedBy', { by: r.requestedBy, at: dateTime(r.finishedAt) })}{r.pipelineRun ? ` · ${r.pipelineRun}` : ''}{r.requests != null ? ` · ${t('op.rehearsalOf', { requests: n(r.requests), failed: n(r.failedRequests) })}` : ''}</span>{r.reason ? <><br /><span className="small">{r.reason}</span></> : null}</td>
            <td data-label={t('op.environment')}>{t(`op.env.${r.environment}`)}</td><td data-label={t('op.build')}>{r.buildId ?? '—'}{r.commitRef ? <><br /><span className="muted small">{t('op.commit', { c: r.commitRef.slice(0, 7) })}</span></> : null}</td>
            <td data-label={t('op.duration')} className="num">{n(Math.round(r.durationMs / 1000))} s</td>
            <td data-label={t('status')}><StatusBadge status={DEP_TONE[r.status]} label={t(`op.st.${r.status}`)} size="sm" /></td>
          </tr>)}</tbody>
          <tfoot className="sticky-total"><tr><th scope="row" colSpan={4}>{t('op.depTotal', { n: n(d.deployments.total) })}</th><td /></tr></tfoot>
        </table></div>
        <Pager page={d.deployments.page} pageSize={d.deployments.pageSize} total={d.deployments.total} onPage={(p) => set({ page: p })} t={t} testid="op-pager" />
      </>}
    </Card>
  </>;
}

function RunbooksTab({ t, d, refresh, open }) {
  const { dateTime } = useFormat();
  const [notice, setNotice] = useState(null);
  const view = (code) => go(BASE, { tab: 'runbooks', runbook: code ?? '' });
  const rb = useQuery({ queryKey: ['tst', 'ops', 'runbook', open], queryFn: () => read(`/tst/ops/runbooks/${encodeURIComponent(open)}`), enabled: Boolean(open), retry: false });
  const done = (text) => { setNotice(text); refresh(); if (open) rb.refetch(); };
  const submit = useMutation({ mutationFn: (r) => post(`/tst/ops/runbooks/${r.code}/submit`, { reason: t('op.submitReason') }), onSuccess: (res, r) => done(t('op.n.submitted', { title: r.title, v: res.versionNo })) });
  const act = useMutation({ mutationFn: (r) => post(`/tst/ops/runbook-requests/${r.requestId}/act`, { action: 'approve' }), onSuccess: (_res, r) => done(t('op.n.approved', { title: r.title })) });
  const failed = submit.error ?? act.error;
  const missing = rb.error && [400, 404].includes(rb.error.status);
  return <CardGrid>
    <Card title={t('op.runbooks')} subtitle={t('op.runbooksNote')} testid="op-runbooks-card">
      {failed && <p role="alert" className="field-error" data-testid="op-runbook-error">{t('op.n.actFailed', { why: whyOf(failed) })}</p>}
      {notice && <p role="status" className="muted small" data-testid="op-runbook-notice">{notice}</p>}
      <ul className="lp-list">{d.runbooks.map((r) => <li key={r.code} data-testid="op-runbook" data-code={r.code} data-status={r.status}>
        <button type="button" className="btn btn-small" onClick={() => view(r.code)} aria-current={open === r.code ? 'true' : undefined} data-testid={`op-open-${r.code}`}>{r.title}</button>{' '}
        <StatusBadge status={RB_TONE[r.status]} label={t(`op.rb.${r.status}`)} size="sm" />{r.versionNo ? <span className="muted small"> · v{r.versionNo}</span> : null}{r.changed && r.status !== 'NOT_SYNCED' ? <span className="small"> · {t('op.changed')}</span> : null}
        {r.approvedVersion ? <span className="muted small"> · {t('op.approvedV', { v: r.approvedVersion, by: r.approvedBy, at: dateTime(r.approvedAt) })}</span> : null}
        {d.can.manage && ['DRAFT', 'REJECTED'].includes(r.status) && !r.changed && <> <button type="button" className="btn btn-small" onClick={() => { setNotice(null); submit.mutate(r); }} disabled={submit.isPending} aria-label={t('op.submitOf', { title: r.title })} data-testid={`op-submit-${r.code}`}>{t('op.submit')}</button></>}
        {r.awaitingMe && <> <button type="button" className="btn btn-small btn-primary" onClick={() => { setNotice(null); act.mutate(r); }} disabled={act.isPending} aria-label={t('op.approveOf', { title: r.title })} data-testid={`op-approve-${r.code}`}>{t('approve')}</button></>}
      </li>)}</ul>
    </Card>
    {open && <Card title={rb.data?.title ?? open} subtitle={rb.data ? `${rb.data.path} · v${rb.data.versionNo}` : ''} testid="op-runbook-view" menu={<button type="button" className="btn btn-small" onClick={() => view(null)} data-testid="op-runbook-close">{t('close')}</button>}>
      {rb.isPending ? <Skeleton label={open} rows={6} /> : missing ? <Missing title={t('op.m.runbook')} body={t('op.m.runbookBody')} back={t('op.m.back')} onBack={() => view(null)} /> : rb.error ? <ErrorState error={rb.error} onRetry={rb.refetch} /> : <>
        <p className="small" data-testid="op-runbook-state"><StatusBadge status={RB_TONE[rb.data.status]} label={t(`op.rb.${rb.data.status}`)} size="sm" /> {rb.data.approved ? t('op.rbApproved', { v: rb.data.approved.versionNo, by: rb.data.approved.by, at: dateTime(rb.data.approved.at) }) : t('op.rbNotApproved')}{rb.data.changedSinceApproved ? ` · ${t('op.rbChanged')}` : ''}</p>
        <pre className="small" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }} data-testid="op-runbook-text">{rb.data.text}</pre>
      </>}
    </Card>}
  </CardGrid>;
}

function OncallTab({ t, d, refresh }) {
  const { dateTime } = useFormat();
  const blank = { username: '', level: 'L2', fromAt: '', toAt: '' };
  const [v, setV] = useState(blank);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [asking, setAsking] = useState(null);
  const [key, setKey] = useState(() => globalThis.crypto.randomUUID());
  const add = useMutation({ mutationFn: () => post('/tst/ops/oncall', { username: v.username.trim(), level: v.level, fromAt: new Date(v.fromAt).toISOString(), toAt: new Date(v.toAt).toISOString() }, key),
    onSuccess: () => { setNotice(t('op.n.shiftAdded', { who: v.username.trim(), level: v.level, from: dateTime(new Date(v.fromAt).toISOString()), to: dateTime(new Date(v.toAt).toISOString()) })); setV(blank); setError(null); setKey(globalThis.crypto.randomUUID()); refresh(); },
    onError: (e) => setError({ form: t('op.n.saveFailed', { why: whyOf(e) }), fields: Object.fromEntries(Object.entries({ username: 'os-user', toAt: 'os-to', fromAt: 'os-from' }).filter(([k]) => e.fields?.[k]).map(([k, f]) => [f, e.fields[k]])), status: e.status ?? null }) });
  const cancel = useMutation({ mutationFn: (s) => post(`/tst/ops/oncall/${s.id}/cancel`), onSuccess: (_r, s) => { setAsking(null); setNotice(t('op.n.cancelled', { who: s.username, level: s.level })); refresh(); } });
  const ack = useMutation({ mutationFn: (p) => post(`/tst/ops/pages/${p.id}/acknowledge`), onSuccess: (_r, p) => { setNotice(t('op.n.acked', { rule: p.rule })); refresh(); } });
  const O = d.oncall;
  const save = (e) => {
    e.preventDefault();
    const problems = {
      'os-user': v.username.trim().length < 2 ? t('op.v.person') : null,
      'os-from': !v.fromAt ? t('op.v.from') : null,
      'os-to': !v.toAt ? t('op.v.to') : v.fromAt && v.toAt <= v.fromAt ? t('op.v.order') : null,
    };
    if (!check(setError, problems, (k) => t('pa.v.summary', { n: k }))) return;
    setError(null); setNotice(null); add.mutate();
  };
  const failed = cancel.error ?? ack.error;
  return <>
    {failed && <p role="alert" className="field-error" data-testid="op-oncall-error">{t('op.n.actFailed', { why: whyOf(failed) })}</p>}
    {notice && <p role="status" className="muted small" data-testid="op-oncall-notice">{notice}</p>}
    <CardGrid>
      <Card title={t('op.onShift')} subtitle={t('op.ackWithin', { m: O.ackMinutes })} testid="op-now">
        <ul className="lp-list">{['L1', 'L2', 'L3'].map((l) => <li key={l} data-testid="op-level" data-level={l}><strong>{l}</strong> · {O.now[l] ?? <span className="muted">{t('op.nobody')}</span>}</li>)}</ul>
      </Card>
      <Card title={t('op.pages')} testid="op-pages-card">
        {!O.pages.length ? <EmptyState compact title={t('op.noPages')} message={t('op.noPagesBody')} /> : <ul className="lp-list">{O.pages.map((p) => <li key={p.id} data-testid="op-page" data-status={p.status}>
          <StatusBadge status={PG_TONE[p.status]} label={t(`op.pg.${p.status}`)} size="sm" /> {p.level} · {p.username ?? t('op.nobody')} · <strong>{p.rule}</strong> {p.message} <span className="muted small">{dateTime(p.pagedAt)}{p.acknowledgedBy ? ` · ${t('op.ackedBy', { who: p.acknowledgedBy, at: dateTime(p.acknowledgedAt) })}` : ''}</span>
          {d.can.ack && ['SENT', 'UNCOVERED'].includes(p.status) && <> <button type="button" className="btn btn-small btn-primary" onClick={() => { setNotice(null); ack.mutate(p); }} disabled={ack.isPending} aria-label={t('op.ackOf', { rule: p.rule, level: p.level })} data-testid={`op-ack-${p.id}`}>{t('op.ack')}</button></>}
        </li>)}</ul>}
      </Card>
    </CardGrid>
    <Card title={t('op.rota')} testid="op-rota">
      {!O.rota.length ? <EmptyState compact title={t('op.noRota')} message={t('op.noRotaBody')} /> : <div className="table-scroll" role="region" aria-label={t('op.rota')} tabIndex={0}><table className="data-table" data-testid="op-rota-table">
        <thead><tr><th>{t('op.person')}</th><th>{t('op.level')}</th><th>{t('op.from')}</th><th>{t('op.to')}</th>{d.can.oncall && <th><span className="sr-only">{t('op.cancelShiftH')}</span></th>}</tr></thead>
        <tbody>{O.rota.map((s) => <tr key={s.id} data-testid="op-shift"><td data-label={t('op.person')}>{s.username}{s.onNow ? <> <StatusBadge status="APPROVED" label={t('op.now')} size="sm" /></> : null}</td><td data-label={t('op.level')}>{s.level}</td><td data-label={t('op.from')}>{dateTime(s.fromAt)}</td><td data-label={t('op.to')}>{dateTime(s.toAt)}</td>
          {d.can.oncall && <td data-label={t('op.cancelShiftH')}>{asking === s.id
            ? <span className="actions-row" role="group" aria-label={t('op.cancelAsk')}><span className="small">{t('op.cancelAsk')}</span><button type="button" className="btn btn-small btn-danger" onClick={() => cancel.mutate(s)} disabled={cancel.isPending} data-testid={`op-cancel-yes-${s.id}`}>{t('op.cancelYes')}</button><button type="button" className="btn btn-small" onClick={() => setAsking(null)}>{t('op.keep')}</button></span>
            : <button type="button" className="btn btn-small" onClick={() => { setNotice(null); setAsking(s.id); }} aria-label={t('op.cancelShift', { level: s.level, who: s.username, from: dateTime(s.fromAt) })} data-testid={`op-cancel-${s.id}`}>{t('cancel')}</button>}</td>}</tr>)}</tbody>
        <tfoot className="sticky-total"><tr><th scope="row" colSpan={d.can.oncall ? 5 : 4}>{t('op.shifts', { n: O.rota.length })}</th></tr></tfoot>
      </table></div>}
      {d.can.oncall && <form className="form-grid" onSubmit={save} noValidate aria-label={t('op.addShift')} data-testid="op-shift-form">
        <FormErrors error={error} labels={{ 'os-user': t('op.person'), 'os-from': t('op.from'), 'os-to': t('op.to') }} testid="os-errors" />
        <Field name="os-user" label={t('op.person')} hint={t('op.personHint')} error={error}><input id="os-user" name="os-user" value={v.username} onChange={(e) => setV({ ...v, username: e.target.value })} required autoComplete="off" data-testid="os-user" /></Field>
        <Field name="os-level" label={t('op.level')}><select name="os-level" value={v.level} onChange={(e) => setV({ ...v, level: e.target.value })} data-testid="os-level">{['L1', 'L2', 'L3'].map((l) => <option key={l} value={l}>{l}</option>)}</select></Field>
        <Field name="os-from" label={t('op.from')} error={error}><input id="os-from" name="os-from" type="datetime-local" value={v.fromAt} onChange={(e) => setV({ ...v, fromAt: e.target.value })} required data-testid="os-from" /></Field>
        <Field name="os-to" label={t('op.to')} error={error}><input id="os-to" name="os-to" type="datetime-local" value={v.toAt} onChange={(e) => setV({ ...v, toAt: e.target.value })} required data-testid="os-to" /></Field>
        <div className="actions-row"><button type="submit" className="btn btn-primary" disabled={add.isPending} data-testid="os-save">{add.isPending ? t('running') : t('op.addShift')}</button></div>
      </form>}
    </Card>
  </>;
}
