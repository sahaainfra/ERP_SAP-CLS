import Truncate from '../../platform/design/Truncate.jsx';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../platform/api/index.js';
import { Card } from '../../platform/design/Card.jsx';
import { KpiRow, KpiTile } from '../../platform/design/Kpi.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { useFormat, useT } from '../../platform/i18n/index.js';
import { useSession } from '../core/api/index.js';
import { Field, can, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSearch } from '../eng/common.js';
import { downloadReport } from '../bi/api.js';
import { ExportOutcome, FormErrors, Tabs, check, onFields, summary, useAdmAct, useExport } from './adminParts.jsx';

// Part 29.03: public API clients and keys (list report, UI v3 §3.1), webhooks with their delivery logs, the developer portal with a sandbox
// try-it, and the usage per client and tier. A client's secret and a webhook's signing secret are shown once, when made. A client with a
// write scope is active only after the director approves it. P740: every form and key action is checked on submit with a summary at its own
// card (no silently disabled button), keeps what was typed when the server refuses, asks before a key is revoked, says what it did, and the
// lists and their exports say their scope and outcome.

const read = async (path) => (await api.get(path)).data;
const write = (path, body) => api.post(path, body, { headers: { 'idempotency-key': globalThis.crypto.randomUUID() } });
const go = (patch) => {
  const p = new URLSearchParams(window.location.search);
  for (const [k, v] of Object.entries(patch)) { if (v === '' || v == null) p.delete(k); else p.set(k, String(v)); }
  navigateTo(`/admin/api${p.toString() ? `?${p}` : ''}`);
};
const CL = { PENDING_APPROVAL: 'IN_REVIEW', ACTIVE: 'APPROVED', SUSPENDED: 'AT_RISK', REVOKED: 'CANCELLED', REJECTED: 'REJECTED' };
const DL = { PENDING: 'DRAFT', DELIVERED: 'APPROVED', FAILED: 'IN_REVIEW', DEAD: 'REJECTED' };
const denied = (t, permission = 'adm.api.view') => <NoPermission what={t('title')} permission={permission} />;
const Notice = ({ text, testid }) => (text ? <p role="status" className="muted small" data-testid={testid}>{text}</p> : null);
const webUrl = (v) => { try { const u = new URL(v); return ['https:', 'http:'].includes(u.protocol) && Boolean(u.hostname); } catch { return false; } };

function Secret({ label, value, onDone }) {
  const t = useT('dev');
  const [copied, setCopied] = useState(null);
  return <div className="dev-secret" role="alert" data-testid="dev-secret">
    <strong>{label}</strong><p className="small">{t('secretOnce')}</p>
    <code className="dev-code">{value}</code>
    <div className="actions-row"><button type="button" className="btn" onClick={async () => { try { await navigator.clipboard.writeText(value); setCopied(true); } catch { setCopied(false); } }}><Truncate text={copied ? t('copied') : t('copy')} /></button>
      <button type="button" className="btn btn-primary" onClick={onDone}><Truncate text={t('saved')} /></button></div>
    {copied === false && <p className="small field-error" data-testid="dev-copy-failed">{t('copyFailed')}</p>}
  </div>;
}

function ClientCard({ c, d, act, notify, onSecret }) {
  const t = useT('dev'); const tf = useT('fin');
  const { dateTime, number } = useFormat();
  const [why, setWhy] = useState('');
  const [sure, setSure] = useState(false); // revoking asks first: the key stops working at once
  const f = `dev-why-${c.id}`;
  const mine = act.error?.at === c.id ? act.error : null;
  const manage = d.canManage && !['REVOKED', 'REJECTED'].includes(c.status);
  const tag = (x) => act.setError(x && { ...x, at: c.id });
  const run = async (what, path, body, done, needs = true) => {
    notify(null);
    if (needs && !check(tag, { [f]: why.trim().length < 5 ? (c.canApprove && what !== 'rotate' && what !== 'revoke' ? t('v.comment') : t('v.reason')) : null }, summary(tf))) return null;
    const r = await act.go(() => write(path, body));
    if (r) { setWhy(''); setSure(false); notify(done(r)); } else act.setError((x) => (x ? { ...onFields(x, { reason: f, comment: f }), at: c.id } : x));
    return r;
  };
  return <li className="dev-card" data-testid="dev-client">
    <div className="actions-row"><strong>{c.name}</strong><StatusBadge status={CL[c.status]} label={t(`cs.${c.status}`)} size="sm" /></div>
    <p className="small"><code>{c.clientId}</code> · {t('secretEnds', { s: c.secretHint })}{c.previousSecretUntil ? ` · ${t('oldValid', { at: dateTime(c.previousSecretUntil) })}` : ''}</p>
    <p className="muted small">{c.role} · {t(`env.${c.environment}`)} · {t(`tierName.${c.tier}`, { n: number(c.perMinute, { decimals: 0 }) })}</p>
    <p className="small">{c.scopes.map((s) => <code key={s} className="dev-chip">{s}</code>)}</p>
    <p className="muted small">{t('use30', { n: number(c.calls30d, { decimals: 0 }), e: number(c.errors30d, { decimals: 0 }), w: number(c.webhooks, { decimals: 0 }) })}{c.lastUsedAt ? ` · ${t('lastUsed', { at: dateTime(c.lastUsedAt) })}` : ''}</p>
    {(c.canApprove || manage) && <form className="dev-decide" noValidate onSubmit={(e) => { e.preventDefault(); if (c.canApprove) run('approve', `/admin/api/clients/requests/${c.requestId}/act`, { action: 'approve', comment: why.trim() || undefined }, () => t('n.approved', { name: c.name }), false); }} aria-busy={act.busy}>
      <FormErrors error={mine} labels={{ [f]: c.canApprove ? t('comment') : t('reason') }} testid="dev-act-errors"
        action={mine?.status === 409 ? <button type="button" className="btn" onClick={() => act.reload()} data-testid="dev-reload"><Truncate text={t('reload')} /></button> : null} />
      <Field name={f} label={c.canApprove ? t('commentReject') : t('reasonKey')} error={mine}><input id={f} name={f} value={why} onChange={(e) => setWhy(e.target.value)} /></Field>
      <div className="actions-row">
        {c.canApprove && <><button type="submit" className="btn btn-primary" disabled={act.busy} data-testid="dev-approve"><Truncate text={t('approve')} /></button>
          <button type="button" className="btn" disabled={act.busy} onClick={() => run('reject', `/admin/api/clients/requests/${c.requestId}/act`, { action: 'reject', comment: why.trim() }, () => t('n.rejected', { name: c.name }))} data-testid="dev-reject"><Truncate text={t('reject')} /></button></>}
        {manage && <><button type="button" className="btn" disabled={act.busy} onClick={async () => { const r = await run('rotate', `/admin/api/clients/${c.id}/rotate`, { reason: why.trim() }, () => t('n.rotated', { name: c.name })); if (r) onSecret(r); }} data-testid="dev-rotate"><Truncate text={t('rotate')} /></button>
          <button type="button" className="btn" disabled={act.busy} aria-expanded={sure} onClick={() => { notify(null); if (check(tag, { [f]: why.trim().length < 5 ? t('v.reason') : null }, summary(tf))) setSure(true); }} data-testid="dev-revoke"><Truncate text={t('revoke')} /></button></>}
      </div>
      {sure && <div className="dev-confirm" role="group" aria-label={t('revokeAsk', { name: c.name })} data-testid="dev-revoke-confirm">
        <p className="small">{t('revokeAsk', { name: c.name })}</p>
        <div className="actions-row"><button type="button" className="btn" onClick={() => setSure(false)}><Truncate text={t('keep')} /></button>
          <button type="button" className="btn btn-danger" disabled={act.busy} onClick={() => run('revoke', `/admin/api/clients/${c.id}/revoke`, { reason: why.trim() }, () => t('n.revoked', { name: c.name }))} data-testid="dev-revoke-yes"><Truncate text={t('revokeYes')} /></button></div>
      </div>}
    </form>}
  </li>;
}

function Clients() {
  const t = useT('dev'); const tf = useT('fin');
  const { number } = useFormat();
  const q = useQuery({ queryKey: ['dev', 'clients'], queryFn: () => read('/admin/api/clients'), retry: false });
  const [f, setF] = useState({ name: '', role: '', scopes: [], tier: 'STANDARD', environment: 'SANDBOX', reason: '' });
  const [shown, setShown] = useState(null);
  const [notice, setNotice] = useState(null);
  const create = useAdmAct('dev'); const act = useAdmAct('dev');
  const secretOf = (r) => setShown({ title: r.data.name, clientId: r.data.clientId, secret: r.data.clientSecret });
  if (q.isPending) return <Skeleton label={t('tab.clients')} rows={4} />;
  if (q.error?.status === 403) return denied(t);
  if (q.error) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const d = q.data;
  const writes = f.scopes.some((s) => d.scopes.find((x) => x.code === s)?.write);
  const labels = { 'dev-name': t('name'), 'dev-role': t('role'), 'dev-scopes': t('scopes'), 'dev-reason': t('reason') };
  const submit = async (e) => {
    e.preventDefault(); setNotice(null);
    const name = f.name.trim();
    if (!check(create.setError, { 'dev-name': name.length < 3 || name.length > 80 ? t('v.name') : null, 'dev-role': !f.role ? t('v.role') : null, 'dev-scopes': !f.scopes.length ? t('v.scopes') : null, 'dev-reason': f.reason.trim().length < 5 ? t('v.reason') : null }, summary(tf))) return;
    const r = await create.go(() => write('/admin/api/clients', { ...f, name, reason: f.reason.trim() }));
    if (r) { secretOf(r); setNotice(writes ? t('n.createdWaits', { name }) : t('n.created', { name })); setF({ ...f, name: '', scopes: [], reason: '' }); }
    else create.setError((x) => onFields(x, { name: 'dev-name', role: 'dev-role', scopes: 'dev-scopes', reason: 'dev-reason' }));
  };
  const active = d.rows.filter((c) => c.status === 'ACTIVE').length; const waiting = d.rows.filter((c) => c.status === 'PENDING_APPROVAL').length;
  return <>
    {shown && <Secret label={t('secretFor', { name: shown.title, id: shown.clientId })} value={shown.secret} onDone={() => setShown(null)} />}
    <Notice text={notice} testid="dev-notice" />
    {d.canManage && <Card title={t('newClient')} subtitle={t('newClientSub')} testid="dev-new">
      <form className="dev-form" noValidate onSubmit={submit} aria-busy={create.busy}>
        <FormErrors error={create.error} labels={labels} testid="dev-errors" />
        <p className="muted small">{t('allNeeded')}</p>
        <Field name="dev-name" label={t('name')} error={create.error}><input id="dev-name" name="dev-name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} maxLength={80} /></Field>
        <Field name="dev-role" label={t('role')} error={create.error}><select id="dev-role" name="dev-role" value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })}><option value="">{t('choose')}</option>{d.roles.map((r) => <option key={r} value={r}>{r}</option>)}</select></Field>
        <Field name="dev-tier" label={t('tier')}><select value={f.tier} onChange={(e) => setF({ ...f, tier: e.target.value })}>{d.tiers.map((x) => <option key={x.code} value={x.code}>{t(`tierName.${x.code}`, { n: number(x.perMinute, { decimals: 0 }) })}</option>)}</select></Field>
        <Field name="dev-env" label={t('environment')}><select value={f.environment} onChange={(e) => setF({ ...f, environment: e.target.value })}><option value="SANDBOX">{t('env.SANDBOX')}</option><option value="LIVE">{t('env.LIVE')}</option></select></Field>
        <fieldset className="dev-scopes" id="dev-scopes" tabIndex={-1} aria-invalid={Boolean(create.error?.fields?.['dev-scopes'])} aria-describedby={create.error?.fields?.['dev-scopes'] ? 'dev-scopes-err' : undefined}><legend>{t('scopes')}</legend>
          {create.error?.fields?.['dev-scopes'] && <p className="field-error" id="dev-scopes-err">{create.error.fields['dev-scopes']}</p>}
          {d.scopes.map((s) => <label key={s.code} className="dev-check"><input type="checkbox" checked={f.scopes.includes(s.code)} onChange={(e) => setF({ ...f, scopes: e.target.checked ? [...f.scopes, s.code] : f.scopes.filter((x) => x !== s.code) })} /> <code>{s.code}</code> {s.label}{s.write ? ` · ${t('writeScope')}` : ''}</label>)}</fieldset>
        <Field name="dev-reason" label={t('reason')} error={create.error}><input id="dev-reason" name="dev-reason" value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} maxLength={500} /></Field>
        {writes && <p className="small muted" data-testid="dev-needs-dir">{t('needsDir')}</p>}
        <button type="submit" className="btn btn-primary" disabled={create.busy} data-testid="dev-create"><Truncate text={create.busy ? t('creating') : t('create')} /></button>
      </form>
    </Card>}
    {!d.rows.length ? <EmptyState title={t('noClients')} message={t('noClientsBody')} /> :
      <Card title={t('tab.clients')} count={{ shown: d.rows.length, total: d.rows.length }} testid="dev-clients">
        <p className="muted small" data-testid="dev-scope">{t('c.scope', { n: d.rows.length, active, waiting })}</p>
        <ul className="dev-cards">{d.rows.map((c) => <ClientCard key={c.id} c={c} d={d} act={act} notify={setNotice} onSecret={secretOf} />)}</ul>
      </Card>}
  </>;
}

function Webhooks() {
  const t = useT('dev'); const tf = useT('fin');
  const { dateTime, number } = useFormat();
  const search = useSearch();
  const hook = search.get('hook') ?? '';
  const status = search.get('status') ?? '';
  const q = useQuery({ queryKey: ['dev', 'hooks'], queryFn: () => read('/admin/api/webhooks'), retry: false });
  const cl = useQuery({ queryKey: ['dev', 'clients'], queryFn: () => read('/admin/api/clients'), retry: false });
  const portal = useQuery({ queryKey: ['dev', 'portal'], queryFn: () => read('/admin/api/portal'), retry: false });
  const dq = new URLSearchParams({ ...(hook ? { webhookId: hook } : {}), ...(status ? { status } : {}) }).toString();
  const log = useQuery({ queryKey: ['dev', 'log', dq], queryFn: () => read(`/admin/api/deliveries${dq ? `?${dq}` : ''}`), retry: false });
  const [f, setF] = useState({ clientRef: '', url: '', events: '' });
  const [shown, setShown] = useState(null);
  const [notice, setNotice] = useState(null);
  const create = useAdmAct('dev'); const act = useAdmAct('dev');
  const x = useExport();
  if (q.isPending) return <Skeleton label={t('tab.webhooks')} rows={4} />;
  if (q.error?.status === 403) return denied(t);
  if (q.error) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const usable = (cl.data?.rows ?? []).filter((c) => !['REVOKED', 'REJECTED'].includes(c.status));
  const events = f.events.split(/[\s,]+/).filter(Boolean);
  const submit = async (e) => {
    e.preventDefault(); setNotice(null);
    if (!check(create.setError, { 'dev-h-client': !f.clientRef ? t('v.client') : null, 'dev-h-url': !webUrl(f.url.trim()) ? t('v.url') : null, 'dev-h-events': !events.length ? t('v.events') : null }, summary(tf))) return;
    const r = await create.go(() => write('/admin/api/webhooks', { clientRef: Number(f.clientRef), url: f.url.trim(), events }));
    if (r) { setShown(r.data.signingSecret); setNotice(t('n.subscribed', { url: f.url.trim() })); setF({ ...f, url: '', events: '' }); }
    else create.setError((y) => onFields(y, { clientRef: 'dev-h-client', url: 'dev-h-url', events: 'dev-h-events' }));
  };
  const doAct = async (fn, done) => { setNotice(null); const r = await act.go(fn); if (r) setNotice(done); };
  const hookName = hook ? q.data.rows.find((w) => String(w.id) === hook)?.url ?? hook : t('allHooks');
  const what = status ? t(`ds.${status}`) : t('all');
  const exp = (format) => x.get(() => downloadReport(`/api/v1/admin/api/deliveries/export?format=${format}${dq ? `&${dq}` : ''}`, `webhook-deliveries.${format}`), t('logSaved', { n: log.data?.total ?? 0, f: format.toUpperCase() }));
  return <>
    {shown && <Secret label={t('signingSecret')} value={shown} onDone={() => setShown(null)} />}
    <Notice text={notice} testid="dev-h-notice" />
    {q.data.canManage && <Card title={t('newHook')} subtitle={t('newHookSub')} testid="dev-new-hook">
      <form className="dev-form" noValidate onSubmit={submit} aria-busy={create.busy}>
        <FormErrors error={create.error} labels={{ 'dev-h-client': t('client'), 'dev-h-url': t('url'), 'dev-h-events': t('events') }} testid="dev-h-errors" />
        <p className="muted small">{t('allNeeded')}</p>
        <Field name="dev-h-client" label={t('client')} error={create.error}><select id="dev-h-client" name="dev-h-client" value={f.clientRef} onChange={(e) => setF({ ...f, clientRef: e.target.value })}><option value="">{t('choose')}</option>{usable.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
        <Field name="dev-h-url" label={t('url')} error={create.error}><input id="dev-h-url" name="dev-h-url" type="url" inputMode="url" value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} placeholder={t('apiPlatform.https')} /></Field>
        <Field name="dev-h-events" label={t('events')} error={create.error}><input id="dev-h-events" name="dev-h-events" value={f.events} onChange={(e) => setF({ ...f, events: e.target.value })} list="dev-event-list" aria-describedby="dev-h-events-help" /></Field>
        <p className="small muted" id="dev-h-events-help">{t('eventsHelp')}</p>
        <datalist id="dev-event-list">{(portal.data?.scopes ?? []).flatMap((s) => s.events).map((e) => <option key={e} value={e} />)}{(portal.data?.events ?? []).map((e) => <option key={e.type} value={e.type} />)}</datalist>
        <button type="submit" className="btn btn-primary" disabled={create.busy} data-testid="dev-h-create"><Truncate text={create.busy ? t('creating') : t('subscribe')} /></button>
      </form>
    </Card>}
    <FormErrors error={act.error} testid="dev-h-act-errors" />
    {!q.data.rows.length ? <EmptyState title={t('noHooks')} message={t('noHooksBody')} /> :
      <ul className="dev-cards" data-testid="dev-hooks">{q.data.rows.map((w) => <li key={w.id} className="dev-card" data-testid="dev-hook">
        <div className="actions-row"><strong className="dev-url">{w.url}</strong><StatusBadge status={w.status === 'ACTIVE' ? 'APPROVED' : 'CANCELLED'} label={t(`hs.${w.status}`)} size="sm" /></div>
        <p className="muted small">{w.client} · {t('secretEnds', { s: w.secretHint })}</p>
        <p className="small">{w.events.map((e) => <code key={e} className="dev-chip">{e}</code>)}</p>
        <p className="small">{t('hookStats', { ok: number(w.ok, { decimals: 0 }), wait: number(w.waiting, { decimals: 0 }), dead: number(w.dead, { decimals: 0 }) })}{w.lastDeliveryAt ? ` · ${t('lastDelivery', { at: dateTime(w.lastDeliveryAt) })}` : ''}</p>
        <div className="actions-row">
          <button type="button" className="btn" onClick={() => go({ hook: w.id, status: '' })}><Truncate text={t('showLog')} /></button>
          {q.data.canManage && <>{w.status === 'ACTIVE' && <button type="button" className="btn" disabled={act.busy} onClick={() => doAct(() => write(`/admin/api/webhooks/${w.id}/test`, {}), t('n.pinged', { url: w.url }))} data-testid="dev-ping"><Truncate text={t('ping')} /></button>}
            <button type="button" className="btn" disabled={act.busy} onClick={() => doAct(() => write(`/admin/api/webhooks/${w.id}/${w.status === 'ACTIVE' ? 'disable' : 'enable'}`, {}), w.status === 'ACTIVE' ? t('n.disabled', { url: w.url }) : t('n.enabled', { url: w.url }))} data-testid="dev-toggle"><Truncate text={w.status === 'ACTIVE' ? t('disable') : t('enable')} /></button></>}
        </div>
        {q.data.canManage && w.status !== 'ACTIVE' && <p className="muted small">{t('enableToTest')}</p>}
      </li>)}</ul>}
    <Card title={t('log')} count={log.data ? { shown: log.data.rows.length, total: log.data.total } : undefined} testid="dev-log">
      <div className="toolbar">
        <Field name="dev-l-hook" label={t('webhook')}><select value={hook} onChange={(e) => go({ hook: e.target.value })}><option value="">{t('all')}</option>{q.data.rows.map((w) => <option key={w.id} value={w.id}>{w.url}</option>)}</select></Field>
        <Field name="dev-l-status" label={t('status')}><select value={status} onChange={(e) => go({ status: e.target.value })}><option value="">{t('all')}</option>{['DELIVERED', 'FAILED', 'PENDING', 'DEAD'].map((s) => <option key={s} value={s}>{t(`ds.${s}`)}</option>)}</select></Field>
        <button type="button" className="btn" disabled={x.busy || !log.data?.total} aria-describedby="dev-log-scope" onClick={() => exp('xlsx')} data-testid="dev-log-xlsx"><Truncate text={x.busy ? t('exporting') : t('exportXlsx')} /></button>
        <button type="button" className="btn" disabled={x.busy || !log.data?.total} aria-describedby="dev-log-scope" onClick={() => exp('csv')} data-testid="dev-log-csv"><Truncate text={x.busy ? t('exporting') : t('exportCsv')} /></button>
      </div>
      {log.data && <p className="muted small" id="dev-log-scope" data-testid="dev-log-scope">{t('log.scope', { shown: log.data.rows.length, n: log.data.total, hook: hookName, status: what })}</p>}
      <ExportOutcome x={x} testid="dev-log-outcome" />
      {log.isPending ? <Skeleton label={t('log')} rows={3} /> : log.error ? <ErrorState error={log.error} onRetry={log.refetch} /> : !log.data.rows.length ? <EmptyState compact title={t('noLog')} message={hook || status ? t('noLogFiltered') : t('noLogBody')} action={hook || status ? <button type="button" className="btn" onClick={() => go({ hook: '', status: '' })}><Truncate text={t('showAllLog')} /></button> : null} /> :
        <ul className="dev-cards">{log.data.rows.map((d) => <li key={d.id} className="dev-card" data-testid="dev-delivery">
          <div className="actions-row"><strong>{d.eventType}</strong><StatusBadge status={DL[d.status]} label={t(`ds.${d.status}`)} size="sm" /></div>
          <p className="muted small"><code>{d.eventId}</code> · {dateTime(d.createdAt)} · {t('attempts', { n: number(d.attempts, { decimals: 0 }) })}{d.responseCode ? ` · HTTP ${d.responseCode}` : ''}{d.replayOf ? ` · ${t('replayOf', { id: d.replayOf })}` : ''}</p>
          {d.error && <p className="small dev-problem">{d.error}</p>}
          {d.nextAttemptAt && <p className="muted small">{t('nextTry', { at: dateTime(d.nextAttemptAt) })}</p>}
          {q.data.canManage && <div className="actions-row"><button type="button" className="btn" disabled={act.busy} onClick={() => doAct(() => write(`/admin/api/deliveries/${d.id}/replay`, {}), t('n.replayed', { id: d.eventId }))} data-testid="dev-replay"><Truncate text={t('replay')} /></button></div>}
        </li>)}</ul>}
    </Card>
  </>;
}

const snippet = (lang, e, base) => {
  const url = `${base}${e.fullPath}`;
  if (lang === 'curl') return `TOKEN=$(curl -s -X POST ${base}/api/public/v1/oauth/token -d grant_type=client_credentials -u "$CLIENT_ID:$CLIENT_SECRET" | jq -r .access_token)\ncurl -X ${e.method} "${url}" -H "Authorization: Bearer $TOKEN"${e.method === 'POST' ? ' -H "Idempotency-Key: $(uuidgen)" -H "Content-Type: application/json" -d @body.json' : ''}`;
  if (lang === 'js') return `const tok = await (await fetch('${base}/api/public/v1/oauth/token', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ grant_type: 'client_credentials', client_id: CLIENT_ID, client_secret: CLIENT_SECRET }) })).json();\nconst res = await fetch('${url}', { method: '${e.method}', headers: { authorization: \`Bearer \${tok.access_token}\`${e.method === 'POST' ? ", 'idempotency-key': crypto.randomUUID(), 'content-type': 'application/json'" : ''} }${e.method === 'POST' ? ', body: JSON.stringify(body)' : ''} });`;
  return `import requests, uuid\ntok = requests.post('${base}/api/public/v1/oauth/token', data={'grant_type': 'client_credentials'}, auth=(CLIENT_ID, CLIENT_SECRET)).json()['access_token']\nr = requests.${e.method.toLowerCase()}('${url}', headers={'Authorization': f'Bearer {tok}'${e.method === 'POST' ? ", 'Idempotency-Key': str(uuid.uuid4())" : ''}}${e.method === 'POST' ? ', json=body' : ''})`;
};

function Portal() {
  const t = useT('dev'); const tf = useT('fin');
  const { number } = useFormat();
  const q = useQuery({ queryKey: ['dev', 'portal'], queryFn: () => read('/admin/api/portal'), retry: false });
  const [lang, setLang] = useState('curl');
  const [open, setOpen] = useState(null);
  const [tryit, setTry] = useState({ clientId: '', secret: '', endpoint: '', query: '' });
  const [result, setResult] = useState(null);
  const run = useAdmAct([]);
  if (q.isPending) return <Skeleton label={t('tab.portal')} rows={6} />;
  if (q.error?.status === 403) return denied(t, 'adm.api.portal');
  if (q.error) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const p = q.data; const base = window.location.origin;
  const send = async (e) => {
    e.preventDefault(); setResult(null);
    if (!check(run.setError, { 'dev-t-client': !tryit.clientId.trim() ? t('v.clientId') : null, 'dev-t-secret': !tryit.secret.trim() ? t('v.secret') : null, 'dev-t-endpoint': !tryit.endpoint ? t('v.endpoint') : null }, summary(tf))) return;
    // the call goes from the browser to the public API; a lost connection is said here and the form keeps what was typed
    const r = await run.go(async () => {
      const tok = await fetch('/api/public/v1/oauth/token', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ grant_type: 'client_credentials', client_id: tryit.clientId.trim(), client_secret: tryit.secret.trim() }) });
      const tj = await tok.json(); if (!tok.ok) return { status: tok.status, body: tj };
      const ep = p.endpoints.find((x) => x.id === tryit.endpoint);
      const res = await fetch(`${ep.fullPath}${tryit.query.trim() ? `?${tryit.query.trim().replace(/^\?/, '')}` : ''}`, { headers: { authorization: `Bearer ${tj.access_token}` } });
      return { status: res.status, body: await res.json().catch(() => null), limit: res.headers.get('ratelimit-remaining') };
    });
    if (r) setResult(r);
  };
  return <>
    <Card title={t('start')} testid="dev-start">
      <ol className="dev-steps"><li>{t('step1')}</li><li>{t('step2', { url: p.tokenUrl, ttl: number(p.tokenTtl / 60, { decimals: 0 }) })}</li><li>{t('step3')}</li></ol>
      <p className="small">{p.deprecationPolicy}</p>
      <p className="small">{t('versions', { v: p.versions.map((v) => `${v.version} (${v.status.toLowerCase()})`).join(', ') })} · {t('tiers', { t: p.tiers.map((x) => `${x.code} ${x.perMinute}/min`).join(', ') })}</p>
    </Card>
    <Card title={t('endpoints')} count={{ shown: p.endpoints.length, total: p.endpoints.length }} testid="dev-endpoints">
      <Tabs prefix="devl" label={t('language')} tabs={['curl', 'js', 'python'].map((l) => [l, t(`lang.${l}`)])} value={lang} onChange={setLang} />
      <div id="devl-panel" role="tabpanel" aria-labelledby={`devl-tab-${lang}`}><ul className="dev-cards">{p.endpoints.map((e) => <li key={e.id} className="dev-card" data-testid="dev-endpoint">
        <div className="actions-row"><strong><code>{e.method} {e.fullPath}</code></strong>{e.deprecated ? <StatusBadge status="AT_RISK" label={t('deprecated', { d: e.sunset })} size="sm" /> : <StatusBadge status="APPROVED" label={e.version} size="sm" />}</div>
        <p className="small">{e.summary}</p>
        <p className="muted small">{t('needs', { s: e.scope })}{e.bulk ? ` · ${t('bulkOk')}` : ''}{e.replacement ? ` · ${t('useInstead', { r: e.replacement })}` : ''}</p>
        <div className="actions-row"><button type="button" className="btn" aria-expanded={open === e.id} onClick={() => setOpen(open === e.id ? null : e.id)}><Truncate text={open === e.id ? t('hideCode') : t('showCode')} /></button></div>
        {open === e.id && <pre className="dev-code" data-testid="dev-snippet">{snippet(lang, e, base)}</pre>}
      </li>)}</ul></div>
    </Card>
    <Card title={t('tryIt')} subtitle={t('tryItSub')} testid="dev-try">
      <form className="dev-form" noValidate onSubmit={send} aria-busy={run.busy}>
        <FormErrors error={run.error} labels={{ 'dev-t-client': t('clientId'), 'dev-t-secret': t('clientSecret'), 'dev-t-endpoint': t('endpoint') }} testid="dev-t-errors" />
        <Field name="dev-t-client" label={t('clientId')} error={run.error}><input id="dev-t-client" name="dev-t-client" value={tryit.clientId} onChange={(e) => setTry({ ...tryit, clientId: e.target.value })} list="dev-sandbox" autoComplete="off" /></Field>
        <datalist id="dev-sandbox">{p.sandbox.map((c) => <option key={c.id} value={c.clientId}>{c.name}</option>)}</datalist>
        <Field name="dev-t-secret" label={t('clientSecret')} error={run.error}><input id="dev-t-secret" name="dev-t-secret" type="password" value={tryit.secret} onChange={(e) => setTry({ ...tryit, secret: e.target.value })} autoComplete="off" /></Field>
        <Field name="dev-t-endpoint" label={t('endpoint')} error={run.error}><select id="dev-t-endpoint" name="dev-t-endpoint" value={tryit.endpoint} onChange={(e) => setTry({ ...tryit, endpoint: e.target.value })}><option value="">{t('choose')}</option>{p.endpoints.filter((e) => e.method === 'GET').map((e) => <option key={e.id} value={e.id}>{e.method} {e.fullPath}</option>)}</select></Field>
        <Field name="dev-t-query" label={t('query')}><input value={tryit.query} onChange={(e) => setTry({ ...tryit, query: e.target.value })} placeholder={t('apiPlatform.page1Pagesize5')} /></Field>
        <button type="submit" className="btn btn-primary" disabled={run.busy} data-testid="dev-t-send"><Truncate text={run.busy ? t('sending') : t('send')} /></button>
      </form>
      {result && <div data-testid="dev-t-result" role="status"><p className="small"><StatusBadge status={result.status < 400 ? 'APPROVED' : 'REJECTED'} label={`HTTP ${result.status}`} size="sm" />{result.limit != null ? ` · ${t('remaining', { n: result.limit })}` : ''}</p><pre className="dev-code">{JSON.stringify(result.body, null, 2).slice(0, 4000)}</pre></div>}
    </Card>
    <Card title={t('webhookGuide')} testid="dev-sig">
      <p className="small">{t('sigHow', { h: p.signature.header, ts: p.signature.timestampHeader, id: p.signature.deliveryHeader, alg: p.signature.algorithm, tol: p.signature.toleranceSeconds })}</p>
      <pre className="dev-code">{"const expected = crypto.createHmac('sha256', SIGNING_SECRET).update(`${req.headers['x-timestamp']}.${rawBody}`).digest('hex');\nconst ok = crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(req.headers['x-signature'].replace('sha256=', '')));"}</pre>
      <p className="small">{t('scopeEvents')}</p>
      <ul className="dev-links">{p.scopes.map((s) => <li key={s.code}><code>{s.code}</code> — {s.label}{s.events.length ? `: ${s.events.join(', ')}` : ''}</li>)}</ul>
    </Card>
    <Card title={t('changelog')} testid="dev-changelog">
      {p.changelog.map((c) => <div key={c.date}><strong>{c.version} · {c.date}</strong><ul className="dev-links">{c.changes.map((x) => <li key={x}>{x}</li>)}</ul></div>)}
    </Card>
  </>;
}

function Usage() {
  const t = useT('dev');
  const { number, dateTime } = useFormat();
  const q = useQuery({ queryKey: ['dev', 'usage'], queryFn: () => read('/admin/api/usage'), retry: false });
  if (q.isPending) return <Skeleton label={t('tab.usage')} rows={4} />;
  if (q.error?.status === 403) return denied(t);
  if (q.error) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const u = q.data;
  return <>
    <p className="muted small" data-testid="dev-u-scope">{t('u.scope', { n: u.days, at: dateTime(new Date(q.dataUpdatedAt).toISOString()) })}</p>
    <KpiRow testid="dev-kpis" label={t('tab.usage')}>
      <KpiTile testid="dev-k-calls" kind="count" label={t('k.calls')} value={number(u.total.calls, { decimals: 0 })} tone="neutral">{t('k.days', { n: u.days })}</KpiTile>
      <KpiTile testid="dev-k-errors" kind="percent" label={t('k.errors')} value={`${u.total.errorRatePct} %`} tone={Number(u.total.errorRatePct) > 5 ? 'warning' : 'success'}>{t('k.errorsN', { n: number(u.total.errors, { decimals: 0 }) })}</KpiTile>
      <KpiTile testid="dev-k-throttled" kind="count" label={t('k.throttled')} value={number(u.total.throttled, { decimals: 0 })} tone={u.total.throttled ? 'warning' : 'success'}>{t('k.throttledHelp')}</KpiTile>
      <KpiTile testid="dev-k-dead" kind="count" label={t('k.dead')} value={number(u.deliveries.dead ?? 0, { decimals: 0 })} tone={u.deliveries.dead ? 'error' : 'success'} to="/admin/api?tab=webhooks&status=DEAD">{t('k.delivered', { n: number(u.deliveries.delivered ?? 0, { decimals: 0 }) })}</KpiTile>
    </KpiRow>
    {!u.total.calls && <p className="muted small" data-testid="dev-u-none">{t('u.none')}</p>}
    <Card title={t('byClient')} testid="dev-by-client">
      {!u.byClient.length ? <p className="muted">{t('noUsage')}</p> : <ul className="dev-cards">{u.byClient.map((c) => <li key={c.id} className="dev-card"><div className="actions-row"><strong>{c.name}</strong><span className="small">{t(`tierName.${c.tier}`, { n: number(c.perMinute, { decimals: 0 }) })}</span></div>
        <p className="small">{t('clientUse', { n: number(c.calls, { decimals: 0 }), e: number(c.errors, { decimals: 0 }), th: number(c.throttled, { decimals: 0 }), ms: number(c.avgMs, { decimals: 0 }) })}</p></li>)}</ul>}
    </Card>
    <Card title={t('byEndpoint')} testid="dev-by-endpoint">
      {!u.byEndpoint.length ? <p className="muted">{t('noUsage')}</p> : <ul className="dev-cards">{u.byEndpoint.map((e) => <li key={e.endpoint} className="dev-card"><strong><code>{e.endpoint}</code></strong><p className="small">{t('clientUse', { n: number(e.calls, { decimals: 0 }), e: number(e.errors, { decimals: 0 }), th: '0', ms: number(e.avgMs, { decimals: 0 }) })}</p></li>)}</ul>}
    </Card>
  </>;
}

export function ApiPlatform() {
  const t = useT('dev');
  const session = useSession();
  const search = useSearch();
  usePageTitle(t('title'));
  const tabs = ['clients', 'webhooks', ...(can(session.data, 'adm.api.portal') ? ['portal'] : []), 'usage'];
  const tab = tabs.includes(search.get('tab')) ? search.get('tab') : 'clients';
  return <section aria-labelledby="dev-h" className="admin-page fin-page fin-masters adm-dev" data-testid="dev-page">
    <PageHeader id="dev-h" title={t('title')} subtitle={t('subtitle')} />
    <div data-testid="dev-tabs"><Tabs prefix="dev" label={t('title')} tabs={tabs.map((k) => [k, t(`tab.${k}`)])} value={tab} onChange={(k) => go({ tab: k === 'clients' ? '' : k, hook: '', status: '' })} /></div>
    <div id="dev-panel" role="tabpanel" aria-labelledby={`dev-tab-${tab}`}>
      {tab === 'clients' && <Clients />}
      {tab === 'webhooks' && <Webhooks />}
      {tab === 'portal' && <Portal />}
      {tab === 'usage' && <Usage />}
    </div>
  </section>;
}
