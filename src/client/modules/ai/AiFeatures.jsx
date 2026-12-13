import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../platform/api/index.js';
import Chart from '../../platform/charts/Chart.jsx';
import { Card, CardGrid } from '../../platform/design/Card.jsx';
import { KpiRow, KpiTile } from '../../platform/design/Kpi.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { useFormat, useT } from '../../platform/i18n/index.js';
import { useSession } from '../core/api/index.js';
import { Field, Link, can, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSearch } from '../eng/common.js';
import { downloadReport } from '../bi/api.js';
import { FormErrors, Scroll, check, summary } from '../bi/biParts.jsx';
import { useGlRunner } from '../fin/JournalsPage.jsx';

// Part 28.01: AI Features & Enablement (configuration page, UI v3 §3.6) with the AI Usage & Cost dashboard and the AI Log report. Every figure
// comes from /api/v1/ai; enabling a feature goes SYSADM → DIR through the approval inbox, and the kill switch stops every AI call at once.

const read = async (path) => (await api.get(path)).data;
const write = (method, path, body) => api[method](path, body, { headers: { 'idempotency-key': globalThis.crypto.randomUUID() } });
const qs = (o) => { const p = new URLSearchParams(Object.entries(o).filter(([, v]) => v !== '' && v != null)); const s = p.toString(); return s ? `?${s}` : ''; };
const go = (patch) => {
  const p = new URLSearchParams(window.location.search);
  for (const [k, v] of Object.entries(patch)) { if (v === '' || v == null) p.delete(k); else p.set(k, String(v)); }
  navigateTo(`/ai/features${p.toString() ? `?${p}` : ''}`);
};
const DAY = 86_400_000;
const PERIODS = [7, 30, 90];
/** The IST calendar date of an instant (the log filters by dates). */
const istDate = (ms) => new Date(ms + 5.5 * 3600_000).toISOString().slice(0, 10);
const wordOf = (t, key, fallback) => { const v = t(key); return v === key ? fallback : v; };
/** One action of the page (P733): the shared runner (its progress and its error with the server's field messages) and the AI queries refreshed after it worked. */
function useAiAct() {
  const cache = useQueryClient(); const r = useGlRunner();
  const go = async (fn) => { const x = await r.run(fn); if (x != null) await cache.invalidateQueries({ queryKey: ['ai'] }); return x; };
  const reload = () => { r.setError(null); return cache.invalidateQueries({ queryKey: ['ai'] }); };
  return { ...r, go, reload };
}
/** The server's field names put on the page's fields (its 400 details), so each message reaches its field. */
const onFields = (error, map) => (error?.fields ? { ...error, fields: Object.fromEntries(Object.entries(error.fields).map(([k, v]) => [map[k] ?? k, v])) } : error);
const TONE = { DRAFT: 'DRAFT', SUBMITTED: 'IN_REVIEW', RETURNED: 'RETURNED', APPROVED: 'APPROVED', REJECTED: 'REJECTED', CANCELLED: 'CANCELLED', SUPERSEDED: 'CANCELLED' };

function KillSwitch() {
  const t = useT('ai'); const tf = useT('fin');
  const q = useQuery({ queryKey: ['ai', 'controls'], queryFn: () => read('/ai/controls'), retry: false });
  const [reason, setReason] = useState('');
  const [notice, setNotice] = useState(null);
  const act = useAiAct();
  if (!q.data) return null;
  const c = q.data;
  const submit = async (e) => {
    e.preventDefault(); setNotice(null);
    if (!check(act.setError, { 'ai-kill-reason': reason.trim().length < 5 ? t('v.reason') : null }, summary(tf))) return;
    const done = await act.go(async () => (await write('post', '/ai/controls/kill-switch', { on: !c.killSwitch, reason: reason.trim() })).data);
    if (done) { setReason(''); setNotice(c.killSwitch ? t('k.resumedNotice') : t('k.stoppedNotice')); }
  };
  return <Card title={c.killSwitch ? t('k.off') : t('k.on')} subtitle={c.killSwitch ? t('k.offBody', { by: c.by ?? '—', reason: c.reason ?? '' }) : t('k.onBody')} testid="ai-kill" className={c.killSwitch ? 'ai-killed' : ''}>
    <StatusBadge status={c.killSwitch ? 'REJECTED' : 'APPROVED'} label={c.killSwitch ? t('k.stateOff') : t('k.stateOn')} />
    {c.can.kill && <form className="actions-row" noValidate onSubmit={submit} data-testid="ai-kill-form" aria-busy={act.busy}>
      <FormErrors error={act.error} labels={{ 'ai-kill-reason': t('k.reason') }} testid="ai-kill-errors" />
      <Field name="ai-kill-reason" label={t('k.reason')} hint={t('k.reasonHint')} error={act.error}><input name="ai-kill-reason" required minLength={5} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
      <button type="submit" className={`btn${c.killSwitch ? '' : ' btn-danger'}`} disabled={act.busy} data-testid="ai-kill-toggle">{act.busy ? t('working') : c.killSwitch ? t('k.resume') : t('k.stop')}</button>
    </form>}
    {notice && <p role="status" data-testid="ai-kill-notice">{notice}</p>}
  </Card>;
}

/** PACK-63 (ff.ai.pack63): the company's AI policy. Hidden while the flag is off (the server answers 404). */
function Policy() {
  const t = useT('ai');
  const { money } = useFormat();
  const cache = useQueryClient();
  // the controls say whether the policy is switched on (ff.ai.pack63), so a company without it never asks for it
  const controls = useQuery({ queryKey: ['ai', 'controls'], queryFn: () => read('/ai/controls'), retry: false });
  const q = useQuery({ queryKey: ['ai', 'policy'], queryFn: () => read('/ai/policy'), retry: false, enabled: controls.data?.policy === true });
  const [draft, setDraft] = useState(null);
  const m = useMutation({ mutationFn: (b) => write('put', '/ai/policy', b), onSuccess: () => { setDraft(null); cache.invalidateQueries({ queryKey: ['ai'] }); } });
  if (!q.data) return null;
  const p = q.data; const d = draft ?? { optedIn: p.optedIn, allowExternal: p.allowExternal, internal: p.internalProviders.join(', '), cap: p.monthlyCap ?? '', accept: false };
  const set = (k, v) => setDraft({ ...d, [k]: v });
  const needNotice = d.optedIn && !p.optedIn;
  const submit = (e) => { e.preventDefault(); m.mutate({ optedIn: d.optedIn, allowExternal: d.allowExternal, internalProviders: String(d.internal).split(',').map((x) => x.trim()).filter(Boolean), monthlyCap: d.cap === '' ? null : Number(d.cap), rowVersion: p.rowVersion, ...(needNotice && d.accept ? { acceptNotice: p.currentNotice } : {}) }); };
  return <Card title={t('pol.title')} subtitle={p.optedIn ? t('pol.optedIn', { by: p.optedInBy ?? '—', notice: p.noticeVersion ?? '' }) : t('pol.notOptedIn')} testid="ai-policy">
    <div className="actions-row"><StatusBadge status={p.optedIn ? 'APPROVED' : 'DRAFT'} label={p.optedIn ? t('pol.on') : t('pol.off')} />
      <StatusBadge status={p.allowExternal ? 'AT_RISK' : 'APPROVED'} label={p.allowExternal ? t('pol.externalYes') : t('pol.externalNo')} size="sm" /></div>
    <p className="muted small">{t('pol.withheld', { list: p.withheld.join(', ') })}</p>
    <p className="muted small" data-testid="ai-policy-spend">{t('pol.spend', { spent: money(p.spentThisMonth), cap: p.monthlyCap == null ? t('pol.noCap') : money(p.monthlyCap) })}</p>
    {p.can.edit && <form className="form-grid" onSubmit={submit}>
      <label><input type="checkbox" checked={d.optedIn} onChange={(e) => set('optedIn', e.target.checked)} data-testid="ai-policy-optin" /> {t('pol.optIn')}</label>
      {needNotice && <label><input type="checkbox" checked={d.accept} onChange={(e) => set('accept', e.target.checked)} data-testid="ai-policy-accept" /> {t('pol.accept', { v: p.currentNotice })}</label>}
      <label><input type="checkbox" checked={d.allowExternal} onChange={(e) => set('allowExternal', e.target.checked)} data-testid="ai-policy-external" /> {t('pol.allowExternal')}</label>
      <Field name="ai-policy-internal" label={t('pol.internal')} hint={t('pol.internalHint')}><input value={d.internal} maxLength={400} onChange={(e) => set('internal', e.target.value)} /></Field>
      <Field name="ai-policy-cap" label={t('pol.cap')} hint={t('pol.capHint')}><input type="number" min={0} step="1" inputMode="decimal" value={d.cap} onChange={(e) => set('cap', e.target.value)} /></Field>
      <div className="actions-row"><button type="submit" className="btn btn-primary" disabled={m.isPending || (needNotice && !d.accept)} data-testid="ai-policy-save">{t('pol.save')}</button></div>
    </form>}
    {m.error && <ErrorState error={m.error} />}
  </Card>;
}

const FEATURE_FIELDS = { providerCode: 'ai-provider', roles: 'ai-roles', 'quota.perUserDaily': 'ai-calls', 'quota.monthlyBudget': 'ai-budget', 'quota.alertPct': 'ai-alert', reason: 'ai-why' };

function FeatureDetail({ id }) {
  const t = useT('ai'); const tf = useT('fin');
  const { dateTime } = useFormat();
  const q = useQuery({ queryKey: ['ai', 'feature', id], queryFn: () => read(`/ai/features/${id}`), retry: false });
  const providers = useQuery({ queryKey: ['ai', 'providers'], queryFn: () => read('/ai/providers'), retry: false });
  const [form, setForm] = useState(null);
  const [why, setWhy] = useState('');
  const [notice, setNotice] = useState(null);
  const act = useAiAct();
  const run = async ({ path, body, method = 'post', done }) => {
    setNotice(null);
    const res = await act.go(async () => (await write(method, `/ai/features/${id}${path}`, body)).data);
    if (!res) return;
    setForm(null); setWhy(''); setNotice(done);
    if (res.id && String(res.id) !== String(id)) go({ id: res.id });
  };
  // one object per error, so the summary takes the focus once (not on every keystroke)
  const error = useMemo(() => onFields(act.error, FEATURE_FIELDS), [act.error]);
  if (q.isPending) return <Skeleton label={t('f.detail')} rows={6} />;
  if (q.error?.status === 404) return <EmptyState title={t('f.missing')} action={<button type="button" className="btn" onClick={() => go({ id: '' })}>{t('back')}</button>} />;
  if (q.error) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const f = q.data;
  const ev = f.evaluation;
  const stale = act.error?.status === 409;
  const labels = { 'ai-provider': t('f.provider'), 'ai-roles': t('f.roles'), 'ai-calls': t('f.perUserDaily'), 'ai-budget': t('f.monthlyBudget'), 'ai-alert': t('f.alertPct'), 'ai-why': t('reason') };
  const save = (e) => {
    e.preventDefault();
    const roles = form.roles.split(',').map((x) => x.trim().toUpperCase()).filter(Boolean);
    const whole = (v, min, max) => v !== '' && Number.isInteger(Number(v)) && Number(v) >= min && (max == null || Number(v) <= max);
    if (!check(act.setError, {
      'ai-roles': !roles.length ? t('v.roles') : roles.some((r) => !/^[A-Z][A-Z0-9-]{1,19}$/.test(r)) ? t('v.roleCodes') : null,
      'ai-calls': whole(form.perUserDaily, 0) ? null : t('v.whole'),
      'ai-budget': form.monthlyBudget !== '' && Number(form.monthlyBudget) >= 0 ? null : t('v.amount'),
      'ai-alert': whole(form.alertPct, 1, 100) ? null : t('v.pct'),
    }, summary(tf))) return;
    run({ method: 'patch', path: '', done: t('savedNotice'), body: { providerCode: form.providerCode, roles,
      quota: { perUserDaily: Number(form.perUserDaily), monthlyBudget: Number(form.monthlyBudget), alertPct: Number(form.alertPct) }, rowVersion: f.rowVersion } });
  };
  const withReason = (path, done) => {
    if (!check(act.setError, { 'ai-why': why.trim().length < 5 ? t('v.reason') : null }, summary(tf))) return;
    run({ path, body: { reason: why.trim() }, done });
  };
  return <Card title={`${f.label} · v${f.versionNo}`} subtitle={`${f.docNo} · ${f.code}`} testid="ai-feature" menu={<button type="button" className="btn" onClick={() => go({ id: '' })}>{t('back')}</button>}>
    <div className="actions-row"><StatusBadge status={TONE[f.status]} label={t(`st.${f.status}`)} />{f.live && <StatusBadge status="APPROVED" label={t('live')} />}{f.status === 'APPROVED' && !f.enabled && <StatusBadge status="CANCELLED" label={t('switchedOff')} />}</div>
    {!form && <FormErrors error={error} labels={labels} testid="ai-feature-errors"
      action={stale ? <button type="button" className="btn" onClick={() => { act.reload(); setForm(null); }} data-testid="ai-reload">{t('reload')}</button> : null} />}
    <dl className="kv" data-testid="ai-feature-settings">
      <dt>{t('f.provider')}</dt><dd>{f.providerCode}</dd>
      <dt>{t('f.prompt')}</dt><dd>{f.promptVersion}</dd>
      <dt>{t('f.tools')}</dt><dd>{f.tools.join(', ') || '—'} <span className="muted small">({t('f.readOnly')})</span></dd>
      <dt>{t('f.roles')}</dt><dd>{f.scope.roles.join(', ') || '—'}</dd>
      <dt>{t('f.projects')}</dt><dd>{f.scope.projects === 'ALL' ? t('f.allProjects') : f.scope.projects.join(', ')}</dd>
      <dt>{t('f.quota')}</dt><dd>{t('f.quotaText', { calls: f.quota.perUserDaily ?? '—', budget: f.quota.monthlyBudget ?? '—', alert: f.quota.alertPct ?? '—' })}</dd>
      <dt>{t('f.output')}</dt><dd>{t('f.outputText')}</dd>
      {f.approvedBy && <><dt>{t('f.approved')}</dt><dd>{f.approvedBy} · {dateTime(f.approvedAt)}</dd></>}
    </dl>
    {f.can.edit && !form && <button type="button" className="btn" onClick={() => { act.setError(null); setNotice(null); setForm({ providerCode: f.providerCode, roles: f.scope.roles.join(', '), perUserDaily: String(f.quota.perUserDaily ?? 50), monthlyBudget: String(f.quota.monthlyBudget ?? 5000), alertPct: String(f.quota.alertPct ?? 80) }); }} data-testid="ai-edit">{t('edit')}</button>}
    {form && <form noValidate data-testid="ai-feature-form" onSubmit={save} aria-busy={act.busy}>
      <FormErrors error={error} labels={labels} testid="ai-feature-errors"
        action={stale ? <button type="button" className="btn" onClick={() => { act.reload(); setForm(null); }} data-testid="ai-reload">{t('reload')}</button> : null} />
      <Field name="ai-provider" label={`${t('f.provider')} *`} error={error}><select name="ai-provider" required value={form.providerCode} onChange={(e) => setForm({ ...form, providerCode: e.target.value })}>{(providers.data ?? []).map((p) => <option key={p.code} value={p.code}>{p.code} · {p.model}</option>)}</select></Field>
      <Field name="ai-roles" label={`${t('f.roles')} *`} hint={t('f.rolesHint')} error={error}><input name="ai-roles" required value={form.roles} onChange={(e) => setForm({ ...form, roles: e.target.value })} /></Field>
      <Field name="ai-calls" label={t('f.perUserDaily')} error={error}><input name="ai-calls" type="number" inputMode="numeric" min={0} value={form.perUserDaily} onChange={(e) => setForm({ ...form, perUserDaily: e.target.value })} /></Field>
      <Field name="ai-budget" label={t('f.monthlyBudget')} error={error}><input name="ai-budget" type="number" inputMode="decimal" min={0} value={form.monthlyBudget} onChange={(e) => setForm({ ...form, monthlyBudget: e.target.value })} /></Field>
      <Field name="ai-alert" label={t('f.alertPct')} error={error}><input name="ai-alert" type="number" inputMode="numeric" min={1} max={100} value={form.alertPct} onChange={(e) => setForm({ ...form, alertPct: e.target.value })} /></Field>
      <p className="muted small">{t('f.saveNote')}</p>
      <div className="actions-row"><button type="submit" className="btn btn-primary" disabled={act.busy}>{act.busy ? t('saving') : t('save')}</button><button type="button" className="btn" onClick={() => { setForm(null); act.setError(null); }}>{t('cancel')}</button></div>
    </form>}
    {notice && <p role="status" data-testid="ai-feature-notice">{notice}</p>}
    <h3>{t('e.title')}</h3>
    {!ev ? <p className="muted">{t('e.none')}</p> : <ul className="wd-todo" data-testid="ai-eval">{ev.cases.map((c) => <li key={c.name}><StatusBadge status={c.passed ? 'APPROVED' : 'REJECTED'} label={c.passed ? t('e.pass') : t('e.fail')} size="sm" /> {c.name} — <span className="muted small">{c.detail}</span></li>)}</ul>}
    {ev && <p className="muted small">{t('e.ranAs', { role: ev.asRole ?? '—', at: dateTime(ev.at), by: ev.by })}</p>}
    <div className="actions-row">
      {f.can.evaluate && <button type="button" className="btn" onClick={() => run({ path: '/evaluate', done: t('e.doneNotice') })} disabled={act.busy} data-testid="ai-evaluate">{act.busy ? t('working') : t('e.run')}</button>}
      {f.can.submit && <button type="button" className="btn btn-primary" onClick={() => run({ path: '/submit', done: t('submittedNotice') })} disabled={act.busy || !ev?.passed} aria-describedby={ev?.passed ? undefined : 'ai-submit-note'} data-testid="ai-submit">{t('submit')}</button>}
      {f.approval?.taskId && <Link to={`/workflow/tasks?task=${f.approval.taskId}`}>{t('approvalTask')}</Link>}
    </div>
    {f.can.submit && !ev?.passed && <p className="muted small" id="ai-submit-note" data-testid="ai-submit-note">{t('e.needPass')}</p>}
    {(f.can.disable || f.can.amend || f.can.withdraw) && <form className="actions-row" noValidate onSubmit={(e) => e.preventDefault()} data-testid="ai-why-form">
      <Field name="ai-why" label={t('reason')} hint={t('k.reasonHint')} error={form ? null : error}><input name="ai-why" required minLength={5} maxLength={500} value={why} onChange={(e) => setWhy(e.target.value)} /></Field>
      {f.can.disable && <button type="button" className="btn btn-danger" disabled={act.busy} onClick={() => withReason('/disable', t('disabledNotice'))} data-testid="ai-disable">{t('disable')}</button>}
      {f.can.amend && <button type="button" className="btn" disabled={act.busy} onClick={() => withReason('/amend', t('amendedNotice'))}>{t('amend')}</button>}
      {f.can.withdraw && <button type="button" className="btn" disabled={act.busy} onClick={() => withReason('/withdraw', t('withdrawnNotice'))}>{t('withdraw')}</button>}
    </form>}
  </Card>;
}

function Features() {
  const t = useT('ai');
  const id = useSearch().get('id');
  const q = useQuery({ queryKey: ['ai', 'features'], queryFn: () => read('/ai/features'), retry: false });
  const providers = useQuery({ queryKey: ['ai', 'providers'], queryFn: () => read('/ai/providers'), retry: false });
  const act = useAiAct();
  const create = async (code) => { const res = await act.go(async () => (await write('post', '/ai/features', { code, providerCode: providers.data?.[0]?.code ?? 'sandbox', roles: [] })).data); if (res) go({ id: res.id }); };
  if (q.isPending) return <Skeleton label={t('tab.features')} rows={5} />;
  if (q.error) return <ErrorState error={q.error} onRetry={q.refetch} />;
  if (id) return <FeatureDetail id={id} />;
  return <>
    <KillSwitch />
    <Policy />
    <p className="muted small" data-testid="ai-provenance">{t('labelNote', { label: q.data.label })}</p>
    <FormErrors error={act.error} testid="ai-features-errors" />
    <CardGrid testid="ai-features">
      {q.data.features.map((f) => <Card key={f.code} title={f.label} subtitle={f.description} testid="ai-feature-card">
        <div className="actions-row">{f.live ? <StatusBadge status="APPROVED" label={t('liveFor', { v: f.live.version, roles: f.live.roles.join(', ') })} /> : <StatusBadge status="DRAFT" label={t('notLive')} />}</div>
        <p className="muted small">{t('f.prompt')}: {f.promptVersion} · {t('f.tools')}: {f.tools.map((x) => `${x.name} (${x.mode})`).join(', ') || '—'} · {t('e.cases', { n: f.cases })}</p>
        <ul className="wd-todo">{f.versions.map((v) => <li key={v.id}><Link to={`/ai/features?id=${v.id}`}>{v.docNo} · v{v.version}</Link> <StatusBadge status={TONE[v.status]} label={t(`st.${v.status}`)} size="sm" /></li>)}</ul>
        {q.data.can.create && !f.versions.some((v) => ['DRAFT', 'SUBMITTED', 'RETURNED'].includes(v.status)) && <button type="button" className="btn" onClick={() => create(f.code)} disabled={act.busy || !providers.data?.length} data-testid="ai-new-version">{t('newVersion')}</button>}
        {q.data.can.create && !providers.data?.length && <p className="muted small">{t('needProvider')}</p>}
      </Card>)}
    </CardGrid>
  </>;
}

const PROVIDER_FIELDS = { code: 'ai-p-code', provider: 'ai-p-provider', model: 'ai-p-model', connector: 'ai-p-connector', priceInPerMTok: 'ai-p-in', priceOutPerMTok: 'ai-p-out' };

function Providers() {
  const t = useT('ai'); const tf = useT('fin');
  const { money } = useFormat();
  const session = useSession();
  const q = useQuery({ queryKey: ['ai', 'providers'], queryFn: () => read('/ai/providers'), retry: false });
  const empty = { code: '', provider: 'anthropic', model: '', connector: '', priceInPerMTok: '', priceOutPerMTok: '' };
  const [form, setForm] = useState(empty);
  const [notice, setNotice] = useState(null);
  const act = useAiAct();
  const set = (k, v) => { setForm({ ...form, [k]: v }); setNotice(null); };
  // a code already in use (409) is said on the code field
  const error = useMemo(() => (act.error?.status === 409 ? { ...act.error, form: summary(tf)(1), fields: { 'ai-p-code': act.error.form } } : onFields(act.error, PROVIDER_FIELDS)), [act.error, tf]);
  if (q.isPending) return <Skeleton label={t('tab.providers')} rows={4} />;
  if (q.error) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const labels = { 'ai-p-code': t('p.code'), 'ai-p-provider': t('p.provider'), 'ai-p-model': t('p.model'), 'ai-p-connector': t('p.connector'), 'ai-p-in': t('p.priceIn'), 'ai-p-out': t('p.priceOut') };
  const price = (v) => (v === '' || !(Number(v) >= 0) ? t('v.amount') : null);
  const add = async (e) => {
    e.preventDefault();
    if (!check(act.setError, {
      'ai-p-code': /^[a-z][a-z0-9_-]{1,39}$/.test(form.code) ? null : t('v.code'),
      'ai-p-model': form.model.trim().length >= 2 ? null : t('v.model'),
      'ai-p-connector': form.connector.trim().length >= 2 ? null : t('v.connector'),
      'ai-p-in': price(form.priceInPerMTok), 'ai-p-out': price(form.priceOutPerMTok),
    }, summary(tf))) return;
    const saved = await act.go(async () => (await write('post', '/ai/providers', { ...form, model: form.model.trim(), connector: form.connector.trim(), priceInPerMTok: Number(form.priceInPerMTok), priceOutPerMTok: Number(form.priceOutPerMTok) })).data);
    if (saved) { setForm(empty); setNotice(t('p.addedNotice', { code: saved.code ?? form.code })); }
  };
  return <>
    <p className="muted">{t('p.note')} <Link to="/admin/integrations">{t('p.hub')}</Link></p>
    {!q.data.length ? <EmptyState compact title={t('p.empty')} /> : <Scroll label={t('tab.providers')}><table className="data-table" data-testid="ai-providers">
      <thead><tr><th>{t('p.code')}</th><th>{t('p.provider')}</th><th>{t('p.model')}</th><th>{t('p.connector')}</th><th className="num">{t('p.priceIn')}</th><th className="num">{t('p.priceOut')}</th><th>{t('p.status')}</th></tr></thead>
      <tbody>{q.data.map((p) => <tr key={p.id}><td data-label={t('p.code')}>{p.code}</td><td data-label={t('p.provider')}>{t(`prov.${p.provider}`)}</td><td data-label={t('p.model')}>{p.model}</td>
        <td data-label={t('p.connector')}>{p.connector} <StatusBadge status={p.connectorStatus === 'ENABLED' ? 'APPROVED' : 'REJECTED'} label={wordOf(t, `p.cs.${p.connectorStatus}`, p.connectorStatus)} size="sm" /></td>
        <td data-label={t('p.priceIn')} className="num">{money(String(p.priceInPerMTok))}</td><td data-label={t('p.priceOut')} className="num">{money(String(p.priceOutPerMTok))}</td><td data-label={t('p.status')}>{wordOf(t, `p.st.${p.status}`, p.status)}</td></tr>)}</tbody>
    </table></Scroll>}
    {can(session.data, 'ai.provider.manage') && <Card title={t('p.add')} testid="ai-provider-form"><form noValidate onSubmit={add} aria-busy={act.busy}>
      <FormErrors error={error} labels={labels} testid="ai-provider-errors" />
      <Field name="ai-p-code" label={`${t('p.code')} *`} hint={t('p.codeHint')} error={error}><input name="ai-p-code" required pattern="[a-z][a-z0-9_-]{1,39}" value={form.code} onChange={(e) => set('code', e.target.value)} /></Field>
      <Field name="ai-p-provider" label={`${t('p.provider')} *`}><select name="ai-p-provider" value={form.provider} onChange={(e) => set('provider', e.target.value)}>{['anthropic', 'openai_compatible', 'sandbox'].map((p) => <option key={p} value={p}>{t(`prov.${p}`)}</option>)}</select></Field>
      <Field name="ai-p-model" label={`${t('p.model')} *`} error={error}><input name="ai-p-model" required value={form.model} onChange={(e) => set('model', e.target.value)} /></Field>
      <Field name="ai-p-connector" label={`${t('p.connector')} *`} hint={t('p.connectorHint')} error={error}><input name="ai-p-connector" required value={form.connector} onChange={(e) => set('connector', e.target.value)} /></Field>
      <Field name="ai-p-in" label={`${t('p.priceIn')} *`} error={error}><input name="ai-p-in" required type="number" inputMode="decimal" min={0} step="any" value={form.priceInPerMTok} onChange={(e) => set('priceInPerMTok', e.target.value)} /></Field>
      <Field name="ai-p-out" label={`${t('p.priceOut')} *`} error={error}><input name="ai-p-out" required type="number" inputMode="decimal" min={0} step="any" value={form.priceOutPerMTok} onChange={(e) => set('priceOutPerMTok', e.target.value)} /></Field>
      <button type="submit" className="btn btn-primary" disabled={act.busy} data-testid="ai-provider-save">{act.busy ? t('saving') : t('p.save')}</button>
    </form>{notice && <p role="status" data-testid="ai-provider-notice">{notice}</p>}</Card>}
  </>;
}

function Usage() {
  const t = useT('ai');
  const { money, number, dateTime } = useFormat();
  const asked = Number(useSearch().get('days'));
  const days = PERIODS.includes(asked) ? asked : 30;
  const q = useQuery({ queryKey: ['ai', 'usage', days], queryFn: () => read(`/ai/usage?days=${days}`), retry: false });
  if (q.error?.status === 403) return <NoPermission what={t('u.title')} permission="ai.usage.view" />;
  if (q.isPending) return <Skeleton label={t('u.title')} rows={5} />;
  if (q.error) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const u = q.data; const T = u.totals; const n = (v) => number(String(v), { decimals: 0 });
  // the log a figure opens covers the same days (from the first IST date of the period)
  const since = Date.now() - days * DAY; const from = istDate(since);
  const log = (extra = '') => `/ai/features?tab=log&from=${from}${extra}`;
  return <>
    <div className="actions-row"><Field name="ai-days" label={t('u.days')}><select value={days} onChange={(e) => go({ days: e.target.value === '30' ? '' : e.target.value })}>{PERIODS.map((d) => <option key={d} value={d}>{t('u.lastDays', { n: d })}</option>)}</select></Field></div>
    <p className="muted" data-testid="ai-usage-scope">{t('u.scope', { days, from: dateTime(new Date(since).toISOString()) })}</p>
    {u.killSwitch && <p role="status" data-testid="ai-usage-killed"><StatusBadge status="REJECTED" label={t('k.stateOff')} size="sm" /> {t('u.killed')}</p>}
    <KpiRow testid="ai-usage-tiles" label={t('u.title')}>
      <KpiTile testid="ai-cost" label={t('u.cost')} kind="money" amount={T.cost} value={money(String(T.cost))} to={log()} />
      <KpiTile testid="ai-calls" label={t('u.calls')} kind="count" value={n(T.calls)} to={log()} />
      <KpiTile label={t('u.blocked')} kind="risk" value={n(T.blocked)} tone={T.blocked ? 'warning' : 'success'} to={log('&outcome=BLOCKED')} />
      <KpiTile label={t('u.errors')} kind="risk" value={n(T.errors)} tone={T.errors ? 'error' : 'success'} to={log('&outcome=ERROR')} />
      <KpiTile label={t('u.tokens')} kind="count" value={n(T.tokensIn + T.tokensOut)} />
      <KpiTile label={t('u.users')} kind="people" value={n(T.users)} />
    </KpiRow>
    {!T.calls ? <div data-testid="ai-usage-nodata"><EmptyState compact title={t('u.none')} message={t('u.noneBody')} /></div> : <Card title={t('u.byFeature')} testid="ai-usage-feature">
      <Scroll label={t('u.byFeature')}><table className="data-table" data-testid="ai-usage-table">
        <thead><tr><th>{t('l.feature')}</th><th className="num">{t('u.calls')}</th><th className="num">{t('o.OK')}</th><th className="num">{t('u.blocked')}</th><th className="num">{t('u.tokens')}</th><th className="num">{t('u.costRs')}</th></tr></thead>
        <tbody>{u.byFeature.map((f) => <tr key={f.code} data-testid="ai-usage-row">
          <td data-label={t('l.feature')}><Link to={log(`&feature=${f.code}`)}>{f.label}</Link></td><td data-label={t('u.calls')} className="num">{n(f.calls)}</td><td data-label={t('o.OK')} className="num">{n(f.ok)}</td>
          <td data-label={t('u.blocked')} className="num">{n(f.blocked)}</td><td data-label={t('u.tokens')} className="num">{n(f.tokens)}</td><td data-label={t('u.costRs')} className="num">{money(String(f.cost))}</td></tr>)}</tbody>
        <tfoot><tr data-testid="ai-usage-total"><th scope="row" data-label={t('l.feature')}>{t('u.total')}</th><td data-label={t('u.calls')} className="num">{n(T.calls)}</td><td data-label={t('o.OK')} className="num">{n(T.ok)}</td>
          <td data-label={t('u.blocked')} className="num">{n(T.blocked)}</td><td data-label={t('u.tokens')} className="num">{n(T.tokensIn + T.tokensOut)}</td><td data-label={t('u.costRs')} className="num">{money(String(T.cost))}</td></tr></tfoot>
      </table></Scroll>
    </Card>}
    <CardGrid>
      <Card title={t('u.byDay')} testid="ai-usage-day">{u.byDay.length ? <Chart type="line" title={t('u.byDay')} exportName="ai-cost-by-day" data={{ categories: u.byDay.map((d) => d.day.slice(5)), unit: '₹', series: [{ name: t('u.cost'), values: u.byDay.map((d) => d.cost) }] }} /> : <EmptyState compact title={t('u.none')} />}</Card>
      <Card title={t('u.byFeatureChart')} testid="ai-usage-chart">{u.byFeature.length ? <Chart type="bar" title={t('u.byFeatureChart')} exportName="ai-cost-by-feature" data={{ categories: u.byFeature.map((f) => f.label), unit: '₹', series: [{ name: t('u.cost'), values: u.byFeature.map((f) => f.cost), drill: u.byFeature.map((f) => log(`&feature=${f.code}`)) }] }} onDrill={(to) => navigateTo(to)} /> : <EmptyState compact title={t('u.none')} />}</Card>
      <Card title={t('u.budgets')} subtitle={t('u.budgetsScope')} testid="ai-budgets">{!u.budgets.length ? <EmptyState compact title={t('u.noLive')} /> : <ul className="wd-topn">{u.budgets.map((b) => <li key={b.code} className="wd-topn-row"><span className="wd-topn-label">{b.label}</span><span className="wd-topn-value">{money(String(b.spent))} / {b.budget == null ? '—' : money(String(b.budget))}{b.pct != null ? ` (${b.pct}%)` : ''}</span></li>)}</ul>}</Card>
    </CardGrid>
  </>;
}

function Log() {
  const t = useT('ai');
  const { money, dateTime, date, number } = useFormat();
  const search = useSearch();
  const session = useSession();
  const filters = { feature: search.get('feature') ?? '', outcome: search.get('outcome') ?? '', user: search.get('user') ?? '', from: search.get('from') ?? '', to: search.get('to') ?? '' };
  const id = search.get('log');
  const dated = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v);
  const problems = { 'ai-l-from': filters.from && !dated(filters.from) ? t('v.date') : null,
    'ai-l-to': filters.to && !dated(filters.to) ? t('v.date') : dated(filters.from) && dated(filters.to) && filters.to < filters.from ? t('v.range') : null };
  const bad = Object.values(problems).some(Boolean);
  const filterError = useMemo(() => (bad ? { form: t('v.filters'), fields: problems } : null), [bad, problems['ai-l-from'], problems['ai-l-to']]);
  const features = useQuery({ queryKey: ['ai', 'features'], queryFn: () => read('/ai/features'), retry: false, enabled: !id });
  const q = useQuery({ queryKey: ['ai', 'logs', filters], queryFn: () => read(`/ai/logs${qs({ ...filters, pageSize: 50 })}`), retry: false, enabled: !id && !bad });
  const one = useQuery({ queryKey: ['ai', 'log', id], queryFn: () => read(`/ai/logs/${id}`), retry: false, enabled: Boolean(id) });
  const [format, setFormat] = useState('xlsx');
  const [file, setFile] = useState(null);
  const download = useMutation({ mutationFn: () => downloadReport(`/api/v1/ai/logs/export${qs({ ...filters, format })}`, `ai-log.${format}`), onSuccess: () => setFile(format), onMutate: () => setFile(null) });
  if (q.error?.status === 403 || one.error?.status === 403) return <NoPermission what={t('l.title')} permission="ai.log.view" />;
  if (id) {
    if (one.isPending) return <Skeleton label={t('l.title')} rows={5} />;
    if (one.error?.status === 404) return <EmptyState title={t('l.missing')} action={<button type="button" className="btn" onClick={() => go({ log: '' })}>{t('back')}</button>} />;
    if (one.error) return <ErrorState error={one.error} onRetry={one.refetch} />;
    const l = one.data;
    return <Card title={`${l.label} · ${dateTime(l.at)}`} subtitle={`${l.user} · ${t(`o.${l.outcome}`)}${l.reason ? ` · ${l.reason}` : ''}`} testid="ai-log-entry" menu={<button type="button" className="btn" onClick={() => go({ log: '' })}>{t('back')}</button>}>
      <dl className="kv"><dt>{t('l.model')}</dt><dd>{l.model ?? '—'}</dd><dt>{t('l.promptVersion')}</dt><dd>{l.promptVersion ?? '—'}</dd><dt>{t('l.tokens')}</dt><dd>{l.tokensIn} / {l.tokensOut}</dd><dt>{t('l.costRs')}</dt><dd>{money(String(l.cost))}</dd><dt>{t('l.redactions')}</dt><dd>{l.redactions}</dd>
        <dt>{t('l.refs')}</dt><dd>{l.contextRefs.length ? l.contextRefs.map((r) => (r.route ? <Link key={r.id} to={r.route}>{r.label}</Link> : <span key={r.id}>{r.label}</span>)) : '—'}</dd><dt>{t('l.request')}</dt><dd className="small">{l.requestRef}</dd></dl>
      <h3>{t('l.prompt')}</h3><pre className="ai-pre" data-testid="ai-log-prompt">{l.prompt ?? '—'}</pre>
      <h3>{t('l.response')} <StatusBadge status="AT_RISK" label={l.aiLabel} size="sm" /></h3><pre className="ai-pre">{l.response ?? '—'}</pre>
    </Card>;
  }
  const range = filters.from && filters.to ? t('l.range', { from: date(filters.from), to: date(filters.to) }) : filters.from ? t('l.since', { from: date(filters.from) }) : filters.to ? t('l.until', { to: date(filters.to) }) : t('l.allDates');
  const total = q.data?.total ?? 0;
  return <>
    <form className="actions-row" data-testid="ai-log-filters" noValidate onSubmit={(e) => e.preventDefault()}>
      <FormErrors error={filterError} labels={{ 'ai-l-from': t('l.from'), 'ai-l-to': t('l.to') }} testid="ai-log-errors" />
      <Field name="ai-l-feature" label={t('l.feature')}><select name="ai-l-feature" value={filters.feature} onChange={(e) => go({ feature: e.target.value })}><option value="">{t('all')}</option>{(features.data?.features ?? []).map((f) => <option key={f.code} value={f.code}>{f.label}</option>)}{filters.feature && !(features.data?.features ?? []).some((f) => f.code === filters.feature) && <option value={filters.feature}>{filters.feature}</option>}</select></Field>
      <Field name="ai-l-outcome" label={t('l.outcome')}><select name="ai-l-outcome" value={filters.outcome} onChange={(e) => go({ outcome: e.target.value })}><option value="">{t('all')}</option>{['OK', 'BLOCKED', 'ERROR'].map((o) => <option key={o} value={o}>{t(`o.${o}`)}</option>)}</select></Field>
      <Field name="ai-l-user" label={t('l.user')}><input name="ai-l-user" value={filters.user} onChange={(e) => go({ user: e.target.value })} /></Field>
      <Field name="ai-l-from" label={t('l.from')} error={filterError}><input name="ai-l-from" type="date" value={filters.from} onChange={(e) => go({ from: e.target.value })} /></Field>
      <Field name="ai-l-to" label={t('l.to')} error={filterError}><input name="ai-l-to" type="date" value={filters.to} onChange={(e) => go({ to: e.target.value })} /></Field>
    </form>
    {!bad && q.data && <p className="muted" data-testid="ai-log-count">{t('l.count', { shown: number(String(q.data.rows.length), { decimals: 0 }), total: number(String(total), { decimals: 0 }), range })}</p>}
    {!bad && can(session.data, 'ai.log.export') && <div className="actions-row" data-testid="ai-log-export-row">
      <Field name="ai-format" label={t('format')}><select name="ai-format" value={format} onChange={(e) => setFormat(e.target.value)}>{['xlsx', 'csv', 'pdf'].map((f) => <option key={f} value={f}>{f.toUpperCase()}</option>)}</select></Field>
      <button type="button" className="btn" onClick={() => download.mutate()} disabled={download.isPending || !total} aria-describedby="ai-log-export-note" data-testid="ai-log-export">{download.isPending ? t('exporting') : t('export')}</button>
      <p className="muted small" id="ai-log-export-note" data-testid="ai-log-export-note">{t('l.exportNote', { total: number(String(total), { decimals: 0 }) })}</p>
    </div>}
    {download.isError && <p role="alert" className="field-error" data-testid="ai-log-export-failed">{t('l.exportFailed')}</p>}
    {file && !download.isPending && <p role="status" data-testid="ai-log-exported">{t('l.exported', { n: number(String(total), { decimals: 0 }), format: file.toUpperCase() })}</p>}
    {bad ? null : q.isPending ? <Skeleton label={t('l.title')} rows={6} /> : q.error ? <ErrorState error={q.error} onRetry={q.refetch} /> : !q.data.rows.length ? <EmptyState title={t('l.empty')} message={t('l.emptyBody')} /> : <>
      <Scroll label={t('l.title')}><table className="data-table" data-testid="ai-log">
        <thead><tr><th>{t('l.at')}</th><th>{t('l.feature')}</th><th>{t('l.user')}</th><th>{t('l.outcome')}</th><th className="num">{t('l.tokens')}</th><th className="num">{t('l.costRs')}</th></tr></thead>
        <tbody>{q.data.rows.map((l) => <tr key={l.id} data-testid="ai-log-row" data-outcome={l.outcome}><td data-label={t('l.at')}><Link to={`/ai/features?tab=log&log=${l.id}`}>{dateTime(l.at)}</Link></td><td data-label={t('l.feature')}>{l.label}</td><td data-label={t('l.user')}>{l.user}</td>
          <td data-label={t('l.outcome')}><StatusBadge status={l.outcome === 'OK' ? 'APPROVED' : l.outcome === 'BLOCKED' ? 'AT_RISK' : 'REJECTED'} label={t(`o.${l.outcome}`)} size="sm" />{l.reason ? <><br /><span className="muted small">{l.reason}</span></> : null}</td>
          <td data-label={t('l.tokens')} className="num">{number(String(l.tokensIn + l.tokensOut), { decimals: 0 })}</td><td data-label={t('l.costRs')} className="num">{money(String(l.cost))}</td></tr>)}</tbody>
      </table></Scroll>
      {total > q.data.rows.length && <p className="muted small" data-testid="ai-log-more">{t('l.more')}</p>}
    </>}
  </>;
}

export function AiFeatures() {
  const t = useT('ai');
  const session = useSession();
  const search = useSearch();
  usePageTitle(t('title'));
  const tabs = ['features', 'providers', ...(can(session.data, 'ai.usage.view') ? ['usage'] : []), ...(can(session.data, 'ai.log.view') ? ['log'] : [])];
  const tab = tabs.includes(search.get('tab')) ? search.get('tab') : 'features';
  return <section aria-labelledby="ai-h" className="fin-page fin-masters ai-feat" data-testid="ai-page">
    <PageHeader id="ai-h" title={t('title')} subtitle={t('subtitle')} />
    <div role="tablist" aria-label={t('title')} className="tabs" data-testid="ai-tabs">
      {tabs.map((k) => <button key={k} type="button" role="tab" aria-selected={tab === k} data-tab={k} className={`btn${tab === k ? ' btn-primary' : ''}`} onClick={() => go({ tab: k === 'features' ? '' : k, id: '', log: '' })}>{t(`tab.${k}`)}</button>)}
    </div>
    {tab === 'features' && <Features />}
    {tab === 'providers' && <Providers />}
    {tab === 'usage' && <Usage />}
    {tab === 'log' && <Log />}
  </section>;
}
