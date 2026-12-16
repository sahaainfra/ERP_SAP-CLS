import { ActionBar } from '../../platform/forms/layout.jsx';
import Truncate from '../../platform/design/Truncate.jsx';
import ReportTable from './ReportTable.jsx';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../platform/api/index.js';
import { Card } from '../../platform/design/Card.jsx';
import { KpiRow, KpiTile } from '../../platform/design/Kpi.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { useFormat, useT } from '../../platform/i18n/index.js';
import { Field, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSearch } from '../eng/common.js';
import { Notice, TS, TicketView, useDraftKey } from './HelpCenter.jsx';
import { FormErrors, Tabs, check, onFields, summary, useAdmAct } from './adminParts.jsx';

// Part 29.08: the Support Desk (worklist): the queue by priority and SLA with the ticket's page and correlation ID, data corrections routed
// to the module owner (implemented only through the module's transaction), knowledge management (articles, tours, announcements) and the
// support dashboard.
// P746: the dashboard says its scope and as-of time and what each figure counts, puts the decision figures first (past SLA, open), tells no
// data from zero, has an exact-value table whose groups each add up to the open tickets, and drills to the queue by status and team; the
// queue says what it shows, and a filter with nothing in it offers every open ticket; a ticket that does not exist is said as missing; the
// correction, the decisions and the article editor are checked on press with a summary that links to the field and keeps what was typed;
// a correction or article retried after a lost connection is the same request; a decision made elsewhere offers Reload.

const read = async (path) => (await api.get(path)).data;
const send = (path, body, key = globalThis.crypto.randomUUID()) => api.post(path, body, { headers: { 'idempotency-key': key } });
const go = (patch) => {
  const p = new URLSearchParams(window.location.search);
  for (const [k, v] of Object.entries(patch)) { if (v === '' || v == null) p.delete(k); else p.set(k, String(v)); }
  navigateTo(`/admin/support${p.toString() ? `?${p}` : ''}`);
};
const CS = { SUBMITTED: 'IN_REVIEW', APPROVED: 'APPROVED', REJECTED: 'REJECTED', IMPLEMENTED: 'COMPLETED' };
const MODULES = ['fin', 'bill', 'pay', 'proc', 'inv', 'hr', 'att', 'site', 'plant', 'proj', 'mdm', 'qa', 'hse', 'ctr', 'bud', 'est', 'bd'];
const FINANCIAL = new Set(['fin', 'bill', 'pay', 'bud']);
const STATUSES = ['NEW', 'ASSIGNED', 'IN_PROGRESS', 'WAITING_USER'];

function CorrectionForm({ ticketId, owners }) {
  const t = useT('hd'); const tf = useT('fin');
  const act = useAdmAct('hd');
  const draft = useDraftKey();
  const blank = { module: 'fin', entity: '', entityId: '', recordRef: '', field: '', current: '', proposed: '', reason: '' };
  const [f, setF] = useState(blank);
  const [notice, setNotice] = useState(null);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const map = { module: 'hd-c-mod', entity: 'hd-c-ent', entityId: 'hd-c-id', recordRef: 'hd-c-ref', 'changes.0.field': 'hd-c-field', 'changes.0.proposed': 'hd-c-new', reason: 'hd-c-why' };
  const save = async () => {
    setNotice(null);
    const problems = {
      'hd-c-ent': /^[a-z][a-z0-9_]{1,59}$/.test(f.entity.trim()) ? null : t('v.entity'),
      'hd-c-id': f.entityId.trim() ? null : t('v.entityId'),
      'hd-c-ref': f.recordRef.trim() ? null : t('v.recordRef'),
      'hd-c-field': f.field.trim() ? null : t('v.field'),
      'hd-c-new': f.proposed.trim() ? null : t('v.proposed'),
      'hd-c-why': f.reason.trim().length < 5 ? t('v.reason') : null,
    };
    if (!problems['hd-c-new'] && f.proposed.trim() === f.current.trim()) problems['hd-c-new'] = t('v.same');
    if (!check(act.setError, problems, summary(tf))) return;
    const r = await act.go(() => send(`/admin/help/tickets/${ticketId}/corrections`, { module: f.module, entity: f.entity.trim(), entityId: f.entityId.trim(), recordRef: f.recordRef.trim(), changes: [{ field: f.field.trim(), ...(f.current.trim() ? { current: f.current.trim() } : {}), proposed: f.proposed.trim() }], reason: f.reason.trim() }, draft.key()));
    if (r) { draft.next(); setF(blank); setNotice(t('n.correction', { ref: r.data.recordRef, owner: r.data.owner })); } else act.setError((e) => onFields(e, map));
  };
  const owner = owners?.[f.module];
  const labels = { 'hd-c-ent': t('table'), 'hd-c-id': t('recordId'), 'hd-c-ref': t('recordRef'), 'hd-c-field': t('field'), 'hd-c-new': t('proposed'), 'hd-c-why': t('reason') };
  return <details className="hd-section" data-testid="hd-correction-form" open={Boolean(act.error || notice) || undefined}><summary><Truncate text={t('requestCorrection')} /></summary>
    <p className="muted small">{t('correctionRule')}</p>
    <Notice text={notice} testid="hd-correction-notice" />
    <form noValidate onSubmit={(e) => { e.preventDefault(); save(); }} aria-busy={act.busy}>
      <FormErrors error={act.error} labels={labels} testid="hd-correction-errors" />
      <div className="hd-form hd-grid">
        <Field name="hd-c-mod" label={t('module')} hint={owner ? (FINANCIAL.has(f.module) ? t('approvedByAud', { r: owner }) : t('approvedBy', { r: owner })) : null}><select id="hd-c-mod" name="hd-c-mod" value={f.module} onChange={set('module')}>{MODULES.map((m) => <option key={m} value={m}>{m}</option>)}</select></Field>
        <Field name="hd-c-ent" label={t('table')} error={act.error}><input id="hd-c-ent" name="hd-c-ent" value={f.entity} onChange={set('entity')} placeholder={t('supportDesk.finJournals')} maxLength={60} /></Field>
        <Field name="hd-c-id" label={t('recordId')} error={act.error}><input id="hd-c-id" name="hd-c-id" value={f.entityId} onChange={set('entityId')} maxLength={60} /></Field>
        <Field name="hd-c-ref" label={t('recordRef')} error={act.error}><input id="hd-c-ref" name="hd-c-ref" value={f.recordRef} onChange={set('recordRef')} maxLength={120} /></Field>
        <Field name="hd-c-field" label={t('field')} error={act.error}><input id="hd-c-field" name="hd-c-field" value={f.field} onChange={set('field')} maxLength={60} /></Field>
        <Field name="hd-c-cur" label={t('current')}><input id="hd-c-cur" name="hd-c-cur" value={f.current} onChange={set('current')} maxLength={500} /></Field>
        <Field name="hd-c-new" label={t('proposed')} error={act.error}><input id="hd-c-new" name="hd-c-new" value={f.proposed} onChange={set('proposed')} maxLength={500} /></Field>
        <Field name="hd-c-why" label={t('reason')} error={act.error}><input id="hd-c-why" name="hd-c-why" value={f.reason} onChange={set('reason')} maxLength={500} /></Field>
      </div>
      <button type="submit" className="btn btn-primary" disabled={act.busy} data-testid="hd-send-correction"><Truncate text={act.busy ? t('sending') : t('sendCorrection')} /></button>
    </form>
  </details>;
}

function Queue() {
  const t = useT('hd');
  const { dateTime, number } = useFormat();
  const search = useSearch();
  const sel = search.get('ticket');
  const scope = search.get('scope') === 'assigned' ? 'assigned' : 'queue';
  const breached = search.get('breached') === '1';
  const status = STATUSES.includes(search.get('status')) ? search.get('status') : '';
  const team = /^[A-Z_]{2,40}$/.test(search.get('team') ?? '') ? search.get('team') : '';
  const qs = new URLSearchParams({ scope, ...(breached ? { breached: '1' } : {}), ...(status ? { status } : {}), ...(team ? { team } : {}) }).toString();
  const q = useQuery({ queryKey: ['hd', 'queue', qs], queryFn: () => read(`/admin/help/tickets?${qs}`), retry: false });
  const opts = useQuery({ queryKey: ['hd', 'options'], queryFn: () => read('/admin/help/options'), retry: false });
  const teams = opts.data?.teams ?? [];
  const filtered = breached || status || team;
  return <>
    <div className="toolbar">
      <Field name="hd-scope" label={t('show')}><select id="hd-scope" value={scope} onChange={(e) => go({ scope: e.target.value === 'queue' ? '' : e.target.value, ticket: '' })}><option value="queue">{t('sc.queue')}</option><option value="assigned">{t('sc.assigned')}</option></select></Field>
      <Field name="hd-status" label={t('status')}><select id="hd-status" value={status} onChange={(e) => go({ status: e.target.value, ticket: '' })}><option value="">{t('allOpen')}</option>{STATUSES.map((s) => <option key={s} value={s}>{t(`s.${s}`)}</option>)}</select></Field>
      <Field name="hd-team" label={t('team')}><select id="hd-team" value={team} onChange={(e) => go({ team: e.target.value, ticket: '' })}><option value="">{t('allTeams')}</option>{teams.map((x) => <option key={x.code} value={x.code}>{x.label}</option>)}</select></Field>
      <label className="hd-check"><input type="checkbox" checked={breached} onChange={(e) => go({ breached: e.target.checked ? '1' : '', ticket: '' })} /> {t('onlyBreached')}</label>
    </div>
    {sel && <><TicketView key={sel} id={sel} work onBack={() => go({ ticket: '' })} /><CorrectionForm key={`c-${sel}`} ticketId={sel} owners={opts.data?.owners} /></>}
    {q.isPending ? <Skeleton label={t('tab.queue')} rows={4} /> : q.error?.status === 403 ? <NoPermission what={t('deskTitle')} permission="hd.ticket.work" /> : q.error ? <ErrorState error={q.error} onRetry={q.refetch} /> : <>
      <p className="muted small" data-testid="hd-queue-scope">{t('queue.scope', { n: number(q.data.rows.length, { decimals: 0 }), total: number(q.data.total, { decimals: 0 }), scope: t(`sc.${scope}`) })}{status ? ` · ${t(`s.${status}`)}` : ''}{team ? ` · ${teams.find((x) => x.code === team)?.label ?? team}` : ''}{breached ? ` · ${t('onlyBreached')}` : ''}</p>
      {!q.data.rows.length ? (filtered
        ? <EmptyState title={t('noMatchQueue')} message={t('noMatchQueueBody')} action={<button type="button" className="btn" onClick={() => go({ breached: '', status: '', team: '', ticket: '' })} data-testid="hd-queue-all"><Truncate text={t('showAllOpen')} /></button>} />
        : <EmptyState title={scope === 'assigned' ? t('noneAssigned') : t('queueEmpty')} message={scope === 'assigned' ? t('noneAssignedBody') : t('queueEmptyBody')} />) :
        <Card title={t('tab.queue')} count={{ shown: q.data.rows.length, total: q.data.total }} testid="hd-queue">
          <ul className="hd-cards">{q.data.rows.map((k) => <li key={k.id} className={`hd-card${k.breached ? ' hd-late' : ''}`} data-testid="hd-queuerow">
            <button type="button" className="hd-cardbtn" aria-current={String(k.id) === sel ? 'true' : undefined} onClick={() => go({ ticket: k.id })}><span className="actions-row"><strong>{k.ticketNo} · {k.subject}</strong><StatusBadge status={TS[k.status]} label={t(`s.${k.status}`)} size="sm" /></span>
              <span className="small">{t(`pr.${k.priority}`)} · {k.teamLabel} · {t('due', { at: dateTime(k.slaDue) })}{k.breached ? ` · ${t('breached')}` : ''}</span>
              <span className="muted small">{k.raisedBy}{k.assignedTo ? ` → ${k.assignedTo}` : ''}{k.pageRef ? ` · ${k.pageRef}` : ''}</span></button>
          </li>)}</ul>
        </Card>}
    </>}
  </>;
}

function Corrections() {
  const t = useT('hd'); const tf = useT('fin');
  const { dateTime, number } = useFormat();
  const q = useQuery({ queryKey: ['hd', 'corrections'], queryFn: () => read('/admin/help/corrections'), retry: false });
  const [txt, setTxt] = useState({});
  const [notice, setNotice] = useState(null);
  const act = useAdmAct('hd');
  const tag = (c) => (x) => act.setError(x && { ...x, at: c.id });
  const decide = async (c, action) => {
    const fld = `hd-ct-${c.id}`; const v = (txt[c.id] ?? '').trim(); setNotice(null);
    if (action === 'reject' && !check(tag(c), { [fld]: v.length < 5 ? t('v.comment') : null }, summary(tf))) return;
    const r = await act.go(() => send(`/admin/help/corrections/${c.id}/act`, { action, comment: v || undefined }));
    if (r) { setTxt({ ...txt, [c.id]: '' }); setNotice(t(`n.c.${action}`, { ref: c.recordRef })); } else act.setError((e) => (e ? { ...onFields(e, { comment: fld }), at: c.id } : e));
  };
  const implement = async (c) => {
    const fld = `hd-ct-${c.id}`; const v = (txt[c.id] ?? '').trim(); setNotice(null);
    if (!check(tag(c), { [fld]: v.length < 3 ? t('v.transactionRef') : null }, summary(tf))) return;
    const r = await act.go(() => send(`/admin/help/corrections/${c.id}/implement`, { transactionRef: v }));
    if (r) { setTxt({ ...txt, [c.id]: '' }); setNotice(t('n.c.implemented', { ref: c.recordRef, tx: v })); } else act.setError((e) => (e ? { ...onFields(e, { transactionRef: fld }), at: c.id } : e));
  };
  if (q.isPending) return <Skeleton label={t('tab.corrections')} rows={3} />;
  if (q.error) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const rows = q.data.rows;
  return <>
    <p className="small muted">{t('correctionRule')}</p>
    <p className="muted small" data-testid="hd-corrections-scope">{t('corrections.scope', { n: number(rows.length, { decimals: 0 }), w: number(rows.filter((c) => c.canApprove).length, { decimals: 0 }), m: number(rows.filter((c) => c.canImplement).length, { decimals: 0 }) })}</p>
    <Notice text={notice} testid="hd-corrections-notice" />
    {!rows.length ? <EmptyState title={t('noCorrections')} message={t('noCorrectionsBody')} /> : <ul className="hd-cards" data-testid="hd-corrections">{rows.map((c) => { const mine = act.error?.at === c.id ? act.error : null; const fld = `hd-ct-${c.id}`; return <li key={c.id} className="hd-card" data-testid="hd-correction">
      <div className="actions-row"><strong>{c.recordRef}</strong><StatusBadge status={CS[c.status]} label={t(`cs.${c.status}`)} size="sm" /></div>
      <p className="small">{c.changes.map((x) => `${x.field}: ${x.current ?? '—'} → ${x.proposed}`).join('; ')}</p>
      <p className="muted small">{c.module} · {c.entity} #{c.entityId} · {t('owner', { r: c.owner })}{c.financial ? ` · ${t('thenAud')}` : ''} · {c.by}, {dateTime(c.createdAt)}</p>
      <p className="small">{c.reason}</p>
      {c.transactionRef && <p className="small">{t('implementedBy', { ref: c.transactionRef, who: c.implementedBy })}</p>}
      {(c.canApprove || c.canImplement) && <form className="hd-form" noValidate onSubmit={(e) => { e.preventDefault(); if (c.canImplement) implement(c); else decide(c, 'approve'); }} aria-busy={act.busy}>
        <FormErrors error={mine} labels={{ [fld]: c.canImplement ? t('transactionRef') : t('comment') }} testid="hd-correction-act-errors"
          action={mine?.status === 409 ? <button type="button" className="btn" onClick={() => act.reload()} data-testid="hd-reload"><Truncate text={t('reload')} /></button> : null} />
        <Field name={fld} label={c.canImplement ? t('transactionRef') : t('comment')} error={mine}><input id={fld} name={fld} value={txt[c.id] ?? ''} onChange={(e) => setTxt({ ...txt, [c.id]: e.target.value })} maxLength={c.canImplement ? 120 : 500} /></Field>
        <div className="actions-row">
          {c.canApprove && <><button type="submit" className="btn btn-primary" disabled={act.busy} data-testid="hd-approve-correction"><Truncate text={t('approve')} /></button>
            <button type="button" className="btn" disabled={act.busy} onClick={() => decide(c, 'reject')} data-testid="hd-reject-correction"><Truncate text={t('reject')} /></button></>}
          {c.canImplement && <button type="submit" className="btn btn-primary" disabled={act.busy} data-testid="hd-implement"><Truncate text={t('implement')} /></button>}
        </div>
      </form>}
    </li>; })}</ul>}
  </>;
}

function Articles() {
  const t = useT('hd'); const tf = useT('fin');
  const { number } = useFormat();
  const q = useQuery({ queryKey: ['hd', 'articles-all'], queryFn: () => read('/admin/help/articles?all=1'), retry: false });
  const blank = { kind: 'ARTICLE', title: '', body: '', module: '', routes: '', roles: '', steps: '', validFrom: '', validTo: '', status: 'PUBLISHED' };
  const [f, setF] = useState(blank);
  const [notice, setNotice] = useState(null);
  const act = useAdmAct('hd');
  const draft = useDraftKey();
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const list = (s) => s.split(/[\s,]+/).filter(Boolean);
  const stepsOf = (s) => s.split('\n').filter((l) => l.trim()).map((l) => { const [title, ...rest] = l.split('|'); return { title: title.trim(), body: (rest.join('|') || title).trim() }; });
  const save = async () => {
    setNotice(null);
    const routes = list(f.routes); const roles = list(f.roles).map((r) => r.toUpperCase());
    const problems = {
      'hd-a-title': f.title.trim().length < 3 ? t('v.articleTitle') : null,
      'hd-a-body': f.body.trim().length < 3 ? t('v.body') : null,
      'hd-a-routes': routes.find((r) => !/^\/[a-z0-9/_-]*$/.test(r)) ? t('v.routes', { r: routes.find((r) => !/^\/[a-z0-9/_-]*$/.test(r)) }) : null,
      'hd-a-roles': roles.find((r) => !/^[A-Z][A-Z0-9_-]{1,19}$/.test(r)) ? t('v.roles', { r: roles.find((r) => !/^[A-Z][A-Z0-9_-]{1,19}$/.test(r)) }) : null,
      'hd-a-steps': f.kind === 'TOUR' && !stepsOf(f.steps).length ? t('v.steps') : null,
      'hd-a-from': f.kind === 'ANNOUNCEMENT' && !f.validFrom ? t('v.from') : null,
      'hd-a-to': f.kind === 'ANNOUNCEMENT' && !f.validTo ? t('v.to') : f.kind === 'ANNOUNCEMENT' && f.validFrom && f.validTo <= f.validFrom ? t('v.toAfter') : null,
    };
    if (!check(act.setError, problems, summary(tf))) return;
    const r = await act.go(() => send('/admin/help/articles', { ...(f.id ? { id: f.id } : {}), kind: f.kind, title: f.title.trim(), body: f.body.trim(), ...(f.module ? { module: f.module } : {}), routes, roles,
      ...(f.kind === 'TOUR' ? { steps: stepsOf(f.steps) } : {}), ...(f.kind === 'ANNOUNCEMENT' ? { validFrom: new Date(f.validFrom).toISOString(), validTo: new Date(f.validTo).toISOString() } : {}), status: f.status }, draft.key()));
    if (r) { draft.next(); setF(blank); setNotice(t('n.article', { title: r.data.title, v: r.data.version, s: t(`as.${r.data.status}`) })); }
    else act.setError((e) => onFields(e, { title: 'hd-a-title', body: 'hd-a-body', routes: 'hd-a-routes', roles: 'hd-a-roles', steps: 'hd-a-steps', validFrom: 'hd-a-from', validTo: 'hd-a-to' }));
  };
  const edit = (a) => { act.setError(null); setNotice(null); draft.next(); setF({ id: a.id, kind: a.kind, title: a.title, body: a.body, module: a.module ?? '', routes: a.routes.join(', '), roles: a.roles.join(', '), steps: a.steps.map((s) => `${s.title} | ${s.body}`).join('\n'), validFrom: a.validFrom ? a.validFrom.slice(0, 16) : '', validTo: a.validTo ? a.validTo.slice(0, 16) : '', status: a.status }); requestAnimationFrame(() => document.getElementById('hd-a-title')?.focus()); };
  if (q.isPending) return <Skeleton label={t('tab.articles')} rows={3} />;
  if (q.error) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const labels = { 'hd-a-title': t('articleTitle'), 'hd-a-body': t('body'), 'hd-a-routes': t('routes'), 'hd-a-roles': t('roles'), 'hd-a-steps': t('tourSteps'), 'hd-a-from': t('from'), 'hd-a-to': t('to') };
  return <>
    <Notice text={notice} testid="hd-article-notice" />
    {q.data.canManage && <Card title={f.id ? t('editArticle') : t('newArticle')} testid="hd-editor">
      <form noValidate onSubmit={(e) => { e.preventDefault(); save(); }} aria-busy={act.busy}>
        <FormErrors error={act.error} labels={labels} testid="hd-article-errors" />
        <div className="hd-form hd-grid">
          <Field name="hd-a-kind" label={t('kind')}><select id="hd-a-kind" name="hd-a-kind" value={f.kind} onChange={set('kind')}>{['ARTICLE', 'TOUR', 'ANNOUNCEMENT'].map((k) => <option key={k} value={k}>{t(`k.${k}`)}</option>)}</select></Field>
          <Field name="hd-a-title" label={t('articleTitle')} error={act.error}><input id="hd-a-title" name="hd-a-title" value={f.title} onChange={set('title')} maxLength={160} /></Field>
          <Field name="hd-a-routes" label={t('routes')} error={act.error}><input id="hd-a-routes" name="hd-a-routes" value={f.routes} onChange={set('routes')} placeholder={t('supportDesk.siteDprs')} /></Field>
          <Field name="hd-a-roles" label={t('roles')} error={act.error}><input id="hd-a-roles" name="hd-a-roles" value={f.roles} onChange={set('roles')} placeholder={t('supportDesk.seCm')} /></Field>
          {f.kind === 'ANNOUNCEMENT' && <><Field name="hd-a-from" label={t('from')} error={act.error}><input id="hd-a-from" name="hd-a-from" type="datetime-local" value={f.validFrom} onChange={set('validFrom')} /></Field><Field name="hd-a-to" label={t('to')} error={act.error}><input id="hd-a-to" name="hd-a-to" type="datetime-local" value={f.validTo} onChange={set('validTo')} /></Field></>}
          <Field name="hd-a-status" label={t('status')}><select id="hd-a-status" name="hd-a-status" value={f.status} onChange={set('status')}>{['DRAFT', 'PUBLISHED', 'RETIRED'].map((s) => <option key={s} value={s}>{t(`as.${s}`)}</option>)}</select></Field>
        </div>
        <Field name="hd-a-body" label={t('body')} error={act.error}><textarea id="hd-a-body" name="hd-a-body" rows={6} value={f.body} onChange={set('body')} maxLength={20000} /></Field>
        {f.kind === 'TOUR' && <Field name="hd-a-steps" label={t('tourSteps')} error={act.error}><textarea id="hd-a-steps" name="hd-a-steps" rows={4} value={f.steps} onChange={set('steps')} placeholder={t('tourStepsPh')} /></Field>}
        <ActionBar><button type="submit" className="btn btn-primary" disabled={act.busy} data-testid="hd-save-article"><Truncate text={act.busy ? t('saving') : t('saveArticle')} /></button>{f.id && <button type="button" className="btn" onClick={() => { act.setError(null); setF(blank); }}><Truncate text={t('cancel')} /></button>}</ActionBar>
      </form>
    </Card>}
    <p className="muted small" data-testid="hd-articles-scope">{t('articles.scope', { n: number(q.data.rows.length, { decimals: 0 }), p: number(q.data.rows.filter((a) => a.status === 'PUBLISHED').length, { decimals: 0 }) })}</p>
    {!q.data.rows.length ? <EmptyState title={t('noKb')} message={t('noKbBody')} /> : <ul className="hd-cards" data-testid="hd-articles">{q.data.rows.map((a) => <li key={a.id} className="hd-card" data-testid="hd-article-row">
      <div className="actions-row"><strong>{a.title}</strong><StatusBadge status={a.status === 'PUBLISHED' ? 'APPROVED' : a.status === 'DRAFT' ? 'DRAFT' : 'CANCELLED'} label={t(`as.${a.status}`)} size="sm" /></div>
      <p className="muted small">{t(`k.${a.kind}`)} · v{a.version}{a.routes.length ? ` · ${a.routes.join(', ')}` : ''}{a.roles.length ? ` · ${a.roles.join(', ')}` : ''}</p>
      {q.data.canManage && <button type="button" className="btn" onClick={() => edit(a)} aria-label={t('editOf', { title: a.title })}><Truncate text={t('edit')} /></button>}
    </li>)}</ul>}
  </>;
}

/** The figures of the desk: past SLA and open first; each says what it counts; the table gives each group's exact values and their total. */
function Dashboard() {
  const [showFigures, setShowFigures] = useState(false);
  const t = useT('hd');
  const { dateTime, number } = useFormat();
  const q = useQuery({ queryKey: ['hd', 'dashboard'], queryFn: () => read('/admin/help/dashboard'), retry: false });
  if (q.isPending) return <Skeleton label={t('tab.dashboard')} rows={4} />;
  if (q.error) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const d = q.data;
  const n = (v) => number(v, { decimals: 0 });
  const groups = [['byPriority', (r) => t(`pr.${r.key}`), null], ['byStatus', (r) => t(`s.${r.key}`), (r) => `/admin/support?status=${r.key}`], ['byCategory', (r) => t(`cat.${r.key}`), null], ['byTeam', (r) => r.label, (r) => `/admin/support?team=${r.key}`]];
  const total = (k) => d[k].reduce((a, r) => a + r.n, 0);
  return <>
    <p className="muted small" data-testid="hd-asof">{t('d.asof', { at: dateTime(new Date(q.dataUpdatedAt).toISOString()) })}</p>
    <KpiRow testid="hd-kpis" label={t('tab.dashboard')}>
      <KpiTile testid="hd-k-breached" kind="count" label={t('k.breached')} value={n(d.breached)} tone={d.breached ? 'error' : 'success'} to="/admin/support?breached=1">{t('k.breachedHelp')}</KpiTile>
      <KpiTile testid="hd-k-open" kind="count" label={t('k.open')} value={n(d.open)} tone={d.open ? 'warning' : 'success'} to="/admin/support">{t('k.openHelp')}</KpiTile>
      <KpiTile testid="hd-k-time" kind="time" label={t('k.time')} value={d.avgResolutionHours == null ? '—' : t('hours', { h: d.avgResolutionHours })} tone="neutral">{d.resolved30 ? t('k.timeHelp', { n: n(d.resolved30) }) : t('k.timeNone')}</KpiTile>
      <KpiTile testid="hd-k-csat" kind="quality" label={t('k.csat')} value={d.avgRating == null ? '—' : `${d.avgRating} / 5`} tone="neutral">{d.ratings30 ? t('k.csatHelp', { n: n(d.ratings30) }) : t('k.csatNone')}</KpiTile>
    </KpiRow>
    <div className="hd-split">
      {groups.map(([k, label, to]) => <Card key={k} title={t(`by.${k}`)} testid={`hd-${k}`}>{!d[k].length ? <p className="muted small">{t('noneOpen')}</p> : <><ul className="hd-list">{d[k].map((r) => <li key={r.key} className="small">{to ? <a href={to(r)} onClick={(e) => { e.preventDefault(); navigateTo(to(r)); }}>{label(r)}: {n(r.n)}</a> : `${label(r)}: ${n(r.n)}`}</li>)}</ul><p className="muted small">{t('groupTotal', { n: n(total(k)) })}</p></>}</Card>)}
    </div>
    <details className="hd-figures" data-testid="hd-figures" onToggle={e => { if (e.currentTarget.open) setShowFigures(true); }}>
      <summary><Truncate text={t('asTable')} /></summary>
      {showFigures && <ReportTable title={t('tab.dashboard')} className="hd-table" data-testid="hd-figures-table" caption={t('tableCaption')}
        rows={[...groups, ['corrections', r => t(`cs.${r.key}`)]].flatMap(([k, label]) => {
          const group = t(`by.${k}`);
          return d[k].length ? d[k].map(r => ({ key: `${k}-${r.key}`, group, value: label(r), count: r.n }))
            : [{ key: k, group, value: t(k === 'corrections' ? 'none' : 'noneOpen'), count: 0 }];
        })} columns={[
          { key: 'group', label: t('col.group') },
          { key: 'value', label: t('col.value') },
          { key: 'count', label: t('col.tickets'), type: 'number' },
        ]} summary={<tfoot>{groups.map(([k]) => <tr className="hd-subtotal" key={k}>
          <th scope="row">{t(`by.${k}`)}</th><td data-label={t('col.value')}>{t('total')}</td>
          <td data-label={t('col.tickets')} className="num" data-testid={`hd-t-${k}`}>{n(total(k))}</td>
        </tr>)}</tfoot>}>
        {row => <tr key={row.key}>
          <th scope="row">{row.group}</th>
          <td data-label={t('col.value')}>{row.value}</td>
          <td className="num" data-label={t('col.tickets')}>{n(row.count)}</td>
        </tr>}
      </ReportTable>}
    </details>
  </>;
}

export function SupportDesk() {
  const t = useT('hd');
  const search = useSearch();
  usePageTitle(t('deskTitle'));
  const tabs = ['queue', 'corrections', 'articles', 'dashboard'];
  const tab = tabs.includes(search.get('tab')) ? search.get('tab') : 'queue';
  return <section aria-labelledby="sd-h" data-testid="sd-page" className="admin-page fin-page fin-masters adm-sd">
    <PageHeader id="sd-h" title={t('deskTitle')} subtitle={t('deskSubtitle')} />
    <div data-testid="sd-tabs"><Tabs prefix="sd" label={t('deskTitle')} tabs={tabs.map((k) => [k, t(`tab.${k}`)])} value={tab} onChange={(k) => go({ tab: k === 'queue' ? '' : k, ticket: '', scope: '', breached: '', status: '', team: '' })} /></div>
    <div id="sd-panel" role="tabpanel" aria-labelledby={`sd-tab-${tab}`}>
      {tab === 'queue' && <Queue />}
      {tab === 'corrections' && <Corrections />}
      {tab === 'articles' && <Articles />}
      {tab === 'dashboard' && <Dashboard />}
    </div>
  </section>;
}
