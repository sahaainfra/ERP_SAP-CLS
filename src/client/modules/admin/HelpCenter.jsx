import { ActionBar } from '../../platform/forms/layout.jsx';
import Truncate from '../../platform/design/Truncate.jsx';
import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, authHeaders, lastApiFailure } from '../../platform/api/index.js';
import { Card } from '../../platform/design/Card.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { browserTransport, uploadFile } from '../../platform/files/upload.js';
import { useFormat, useLang, useT } from '../../platform/i18n/index.js';
import { ROLES, TASKS, inLang } from '../../../shared/guides/site-roles.js';
import Markdown from '../../platform/Markdown.jsx';
import { Field, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSearch } from '../eng/common.js';
import { Missing } from '../ai/aiParts.jsx';
import { FormErrors, Tabs, check, onFields, summary, useAdmAct } from './adminParts.jsx';

// Part 29.08: Help & Support (form / wizard, UI v3 §3.3, phone first). Raise a ticket in three steps — what happened (with the page and the
// last failed call captured), details with a screenshot, how to be told — then follow it, answer, rate it; the knowledge base; release notes.
// P745: each step is checked on Next (and every step again on Send) with a summary that links to the field and keeps what was typed (no
// silently disabled button); a send retried after a lost connection is the same request (one idempotency key per draft), so no ticket is
// raised twice; a screenshot that could not be attached is said, with the ticket kept; a ticket or article that does not exist is said as
// missing; a reply, a rating and the support team's actions are checked on press; a cancel is asked first; a ticket changed elsewhere offers
// Reload; the lists and the search say what they show, and a search with nothing in it offers every article.

const read = async (path) => (await api.get(path)).data;
const send = (path, body, key = globalThis.crypto.randomUUID()) => api.post(path, body, { headers: { 'idempotency-key': key } });
const transport = browserTransport(authHeaders);
const go = (patch) => {
  const p = new URLSearchParams(window.location.search);
  for (const [k, v] of Object.entries(patch)) { if (v === '' || v == null) p.delete(k); else p.set(k, String(v)); }
  navigateTo(`/help${p.toString() ? `?${p}` : ''}`);
};
export const TS = { NEW: 'SUBMITTED', ASSIGNED: 'IN_REVIEW', IN_PROGRESS: 'IN_REVIEW', WAITING_USER: 'RETURNED', RESOLVED: 'APPROVED', CLOSED: 'COMPLETED', CANCELLED: 'CANCELLED' };
const OPEN = ['NEW', 'ASSIGNED', 'IN_PROGRESS', 'WAITING_USER'];
const SHOT_MAX = 10 * 1024 * 1024;
export const Notice = ({ text, testid }) => (text ? <p role="status" className="muted small" data-testid={testid}>{text}</p> : null);
/** One idempotency key per draft: a retry of the same draft (after a lost connection) is the same request; a new draft gets a new key. */
export function useDraftKey() { const k = useRef(globalThis.crypto.randomUUID()); return { key: () => k.current, next: () => { k.current = globalThis.crypto.randomUUID(); } }; }

function Raise() {
  const t = useT('hd'); const tf = useT('fin');
  const { dateTime } = useFormat();
  const search = useSearch();
  const from = search.get('from') ?? '';
  const failure = lastApiFailure();
  const opts = useQuery({ queryKey: ['hd', 'options'], queryFn: () => read('/admin/help/options'), retry: false });
  const [step, setStep] = useState(1);
  const [f, setF] = useState({ category: 'BUG', priority: 'MEDIUM', subject: '', description: '', attachFailure: Boolean(failure), email: false, whatsapp: false });
  const [shot, setShot] = useState(null);
  const [done, setDone] = useState(null);
  const act = useAdmAct('hd');
  const draft = useDraftKey();
  const problemsOf = (n) => (n === 1 ? { 'hd-subject': f.subject.trim().length < 5 ? t('v.subject') : null }
    : n === 2 ? { 'hd-desc': f.description.trim().length < 10 ? t('v.description') : null, 'hd-shot': !shot ? null : !/^image\//.test(shot.type) ? t('v.shotType') : shot.size > SHOT_MAX ? t('v.shotSize') : null } : {});
  const next = () => { if (check(act.setError, problemsOf(step), summary(tf))) { act.setError(null); setStep(step + 1); } };
  const raise = async () => {
    for (const n of [1, 2]) { const p = problemsOf(n); if (Object.values(p).some(Boolean)) { setStep(n); check(act.setError, p, summary(tf)); return; } }
    const pathOnly = from.split('?')[0]; const m = /\/(\d+)(?:\/|$)/.exec(pathOnly);
    const r = await act.go(async () => {
      const res = await send('/admin/help/tickets', { subject: f.subject.trim(), description: f.description.trim(), category: f.category, priority: f.priority, ...(from ? { pageRef: from.slice(0, 300), pageTitle: (search.get('title') ?? '').slice(0, 160) || undefined, ...(m ? { entityId: m[1] } : {}) } : {}),
        ...(f.attachFailure && failure ? { correlationId: failure.correlationId ?? undefined, failedCall: failure } : {}), userAgent: navigator.userAgent.slice(0, 300), channels: [...(f.email ? ['EMAIL'] : []), ...(f.whatsapp ? ['WHATSAPP'] : [])] }, draft.key());
      let shotFailed = null;
      // the ticket is raised: a screenshot that cannot be attached is said on the ticket, not as a failure of the ticket
      if (shot) { try { const stored = await uploadFile(shot, { transport, entity: 'hd_tickets', entityId: res.data.id, stripExif: true }); await send(`/admin/help/tickets/${res.data.id}/screenshot`, { fileId: stored.id }); } catch (e) { shotFailed = e?.message ?? String(e); } }
      return { ...res.data, shotFailed };
    });
    if (r) { draft.next(); setDone(r); } else act.setError((e) => onFields(e, { subject: 'hd-subject', description: 'hd-desc', category: 'hd-cat', priority: 'hd-prio' }));
  };
  if (done) return <Card title={t('raised', { no: done.ticketNo })} testid="hd-raised"><p role="status">{t('raisedBody', { due: dateTime(done.slaDue) })}</p>
    {done.shotFailed && <p role="alert" className="field-error" data-testid="hd-shot-failed">{t('shotFailed', { why: done.shotFailed })}</p>}
    <button type="button" className="btn btn-primary hd-wide" onClick={() => go({ tab: 'mine', ticket: done.id, from: '', title: '' })}><Truncate text={t('follow')} /></button></Card>;
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const labels = { 'hd-subject': t('subject'), 'hd-desc': t('description'), 'hd-shot': t('screenshot'), 'hd-cat': t('category'), 'hd-prio': t('priority') };
  return <Card title={t('raiseTitle')} subtitle={t('raiseSub')} testid="hd-raise-form">
    <ol className="hd-steps" aria-label={t('steps')}>{[1, 2, 3].map((n) => <li key={n} aria-current={step === n ? 'step' : undefined} className={step === n ? 'hd-step-on' : step > n ? 'hd-step-done' : ''}>{n}. {t(`step${n}`)}</li>)}</ol>
    <form noValidate onSubmit={(e) => { e.preventDefault(); if (step < 3) next(); else raise(); }} aria-busy={act.busy}>
      <FormErrors error={act.error} labels={labels} testid="hd-raise-errors" />
      {step === 1 && <div className="hd-form">
        <Field name="hd-cat" label={t('category')} error={act.error}><select id="hd-cat" name="hd-cat" value={f.category} onChange={set('category')}>{(opts.data?.categories ?? ['BUG']).map((c) => <option key={c} value={c}>{t(`cat.${c}`)}</option>)}</select></Field>
        <Field name="hd-subject" label={t('subject')} error={act.error} hint={t('subjectHint')}><input id="hd-subject" name="hd-subject" value={f.subject} onChange={set('subject')} maxLength={160} required /></Field>
        <div className="hd-context small" data-testid="hd-context">
          <p>{from ? t('fromPage', { page: search.get('title') || from }) : t('noPage')}</p>
          {failure && <label className="hd-check"><input type="checkbox" checked={f.attachFailure} onChange={set('attachFailure')} /> {t('attachFailure', { status: failure.status ?? '—', id: (failure.correlationId ?? '').slice(0, 8) })}</label>}
        </div>
      </div>}
      {step === 2 && <div className="hd-form">
        <Field name="hd-desc" label={t('description')} error={act.error} hint={t('descHint')}><textarea id="hd-desc" name="hd-desc" rows={6} value={f.description} onChange={set('description')} maxLength={4000} required /></Field>
        <Field name="hd-prio" label={t('priority')} error={act.error}><select id="hd-prio" name="hd-prio" value={f.priority} onChange={set('priority')}>{(opts.data?.priorities ?? ['LOW', 'MEDIUM', 'HIGH', 'URGENT']).map((p) => <option key={p} value={p}>{t(`pr.${p}`)}</option>)}</select></Field>
        <Field name="hd-shot" label={t('screenshot')} error={act.error}><input id="hd-shot" name="hd-shot" type="file" accept="image/*" capture="environment" onChange={(e) => setShot(e.target.files?.[0] ?? null)} /></Field>
        <p className="muted small">{shot ? t('shotChosen', { name: shot.name }) : t('shotHelp')}</p>
      </div>}
      {step === 3 && <div className="hd-form">
        <p className="small">{t('updatesInApp')}</p>
        <label className="hd-check"><input type="checkbox" checked={f.email} onChange={set('email')} /> {t('byEmail')}</label>
        <label className="hd-check"><input type="checkbox" checked={f.whatsapp} onChange={set('whatsapp')} /> {t('byWhatsapp')}</label>
        <p className="muted small" data-testid="hd-review">{t('review', { subject: f.subject.trim(), category: t(`cat.${f.category}`), priority: t(`pr.${f.priority}`) })}</p>
      </div>}
      {opts.error && <ErrorState error={opts.error} onRetry={opts.refetch} />}
      <ActionBar>
        {step > 1 && <button type="button" className="btn" disabled={act.busy} onClick={() => { act.setError(null); setStep(step - 1); }}><Truncate text={t('back')} /></button>}
        {step < 3 ? <button type="submit" className="btn btn-primary" data-testid="hd-next"><Truncate text={t('next')} /></button>
          : <button type="submit" className="btn btn-primary" disabled={act.busy} data-testid="hd-submit"><Truncate text={act.busy ? t('sending') : t('submit')} /></button>}
      </ActionBar>
    </form>
  </Card>;
}

/** One ticket: its timeline, the person's reply, cancel, reopen and rating; with `work`, the support team's actions. `onBack` leaves it. */
export function TicketView({ id, work = false, onBack }) {
  const t = useT('hd'); const tf = useT('fin');
  const { dateTime } = useFormat();
  const q = useQuery({ queryKey: ['hd', 'ticket', id], queryFn: () => read(`/admin/help/tickets/${id}`), retry: false });
  const [text, setText] = useState('');
  const [rating, setRating] = useState(0);
  const [asking, setAsking] = useState(false);
  const [notice, setNotice] = useState(null);
  const act = useAdmAct('hd');
  if (q.isPending) return <Skeleton label={t('ticket')} rows={4} />;
  if (q.error?.status === 404) return <Missing title={t('m.ticket')} body={t('m.ticketBody')} back={t('m.back')} onBack={onBack} />;
  if (q.error) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const k = q.data;
  const note = `hd-note-${id}`; const stars = `hd-stars-${id}`;
  const open = OPEN.includes(k.status);
  const run = async (body, said, problems = {}) => {
    setNotice(null);
    if (!check(act.setError, problems, summary(tf))) return;
    const r = await act.go(() => send(`/admin/help/tickets/${id}/act`, body));
    if (r) { setText(''); setAsking(false); setNotice(said); } else act.setError((e) => onFields(e, { note, resolution: note }));
  };
  const len = (n, msg) => (text.trim().length < n ? msg : null);
  const rate = async () => {
    setNotice(null);
    if (!check(act.setError, { [stars]: rating ? null : t('v.rating') }, summary(tf))) return;
    const r = await act.go(() => send(`/admin/help/tickets/${id}/rating`, { rating, comment: text.trim() || undefined }));
    if (r) { setText(''); setNotice(t('n.rated', { no: k.ticketNo })); } else act.setError((e) => onFields(e, { rating: stars, comment: note }));
  };
  return <Card title={`${k.ticketNo} · ${k.subject}`} subtitle={`${t(`cat.${k.category}`)} · ${t(`pr.${k.priority}`)} · ${k.teamLabel}`} testid="hd-ticket">
    <p className="small"><StatusBadge status={TS[k.status]} label={t(`s.${k.status}`)} size="sm" /> · {t('due', { at: dateTime(k.slaDue) })}{k.breached ? ` · ${t('breached')}` : ''}{k.escalationLevel ? ` · ${t('escalated', { n: k.escalationLevel })}` : ''}{k.assignedTo ? ` · ${t('assignedTo', { who: k.assignedTo })}` : ''}</p>
    <p className="small">{k.description}</p>
    {k.pageRef && <p className="muted small">{t('page')}: <code className="hd-code">{k.pageRef}</code></p>}
    {k.correlationId && <p className="muted small">{t('correlation')}: <code className="hd-code" data-testid="hd-correlation">{k.correlationId}</code></p>}
    {k.failedCall && <p className="muted small">{t('failedCall', { status: k.failedCall.status ?? '—', path: k.failedCall.path ?? '' })}</p>}
    {k.resolution && <p className="small hd-resolution"><strong>{t('resolution')}:</strong> {k.resolution}</p>}
    <h3 className="hd-h"><Truncate lines={2} text={t('timeline', { n: k.notes.length })} /></h3>
    <ol className="hd-timeline">{k.notes.map((n) => <li key={n.id} className={n.internal ? 'hd-internal' : ''}><span className="muted small">{dateTime(n.at)} · {n.by}{n.internal ? ` · ${t('internal')}` : ''}</span><br />{n.body}</li>)}</ol>
    <Notice text={notice} testid="hd-notice" />
    <form noValidate onSubmit={(e) => { e.preventDefault(); run({ action: 'comment', note: text.trim() }, t('n.sent'), { [note]: len(2, t('v.reply')) }); }} aria-busy={act.busy}>
      <FormErrors error={act.error} labels={{ [note]: work ? t('noteOrResolution') : t('reply'), [stars]: t('rating') }} testid="hd-ticket-errors"
        action={act.error?.status === 409 ? <button type="button" className="btn" onClick={() => act.reload()} data-testid="hd-reload"><Truncate text={t('reload')} /></button> : null} />
      {!['CLOSED', 'CANCELLED'].includes(k.status) && <Field name={note} label={work ? t('noteOrResolution') : t('reply')} error={act.error}><textarea id={note} name={note} rows={3} value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} /></Field>}
      <ActionBar>
        {!['CLOSED', 'CANCELLED'].includes(k.status) && <button type="submit" className="btn" disabled={act.busy} data-testid="hd-comment"><Truncate text={t('sendNote')} /></button>}
        {work && k.canWork && open && <>
          {k.status === 'NEW' && <button type="button" className="btn" disabled={act.busy} onClick={() => run({ action: 'assign' }, t('n.assigned', { no: k.ticketNo }))} data-testid="hd-assign"><Truncate text={t('takeIt')} /></button>}
          <button type="button" className="btn" disabled={act.busy} onClick={() => run({ action: 'wait', note: text.trim() }, t('n.asked', { no: k.ticketNo }), { [note]: len(2, t('v.ask')) })} data-testid="hd-ask"><Truncate text={t('askUser')} /></button>
          <button type="button" className="btn btn-primary" disabled={act.busy} onClick={() => run({ action: 'resolve', resolution: text.trim() }, t('n.resolved', { no: k.ticketNo }), { [note]: len(5, t('v.resolution')) })} data-testid="hd-resolve"><Truncate text={t('resolve')} /></button>
        </>}
        {k.mine && open && !work && <button type="button" className="btn" disabled={act.busy} onClick={() => setAsking(true)} data-testid="hd-cancel"><Truncate text={t('cancelTicket')} /></button>}
        {k.mine && k.status === 'RESOLVED' && !work && <button type="button" className="btn" disabled={act.busy} onClick={() => run({ action: 'reopen', note: text.trim() || undefined }, t('n.reopened', { no: k.ticketNo }))} data-testid="hd-reopen"><Truncate text={t('reopen')} /></button>}
      </ActionBar>
      {asking && <div className="hd-confirm" role="group" aria-label={t('cancelTicket')} data-testid="hd-cancel-confirm">
        <p className="small">{t('cancelAsk', { no: k.ticketNo })}</p>
        <div className="actions-row"><button type="button" className="btn" onClick={() => setAsking(false)}><Truncate text={t('keepIt')} /></button>
          <button type="button" className="btn btn-primary" disabled={act.busy} onClick={() => run({ action: 'cancel' }, t('n.cancelled', { no: k.ticketNo }))} data-testid="hd-cancel-yes"><Truncate text={t('cancelYes')} /></button></div>
      </div>}
    </form>
    {k.canRate && !work && <form className="hd-rate" noValidate onSubmit={(e) => { e.preventDefault(); rate(); }} data-testid="hd-rate"><p className="small">{t('rateAsk')}</p>
      <div className="hd-stars" role="radiogroup" id={stars} tabIndex={-1} aria-label={t('rating')} aria-invalid={act.error?.fields?.[stars] ? true : undefined}>{[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" role="radio" aria-checked={rating === n} className={`btn${rating >= n ? ' btn-primary' : ''}`} onClick={() => setRating(n)} aria-label={t('stars', { n })}>★</button>)}</div>
      {act.error?.fields?.[stars] && <p className="field-error small">{act.error.fields[stars]}</p>}
      <button type="submit" className="btn btn-primary hd-wide" disabled={act.busy} data-testid="hd-send-rating"><Truncate text={act.busy ? t('sending') : t('sendRating')} /></button></form>}
    {k.rating && <p className="small">{t('rated', { n: k.rating })}</p>}
    {onBack && <button type="button" className="btn" onClick={onBack} data-testid="hd-back"><Truncate text={t('m.back')} /></button>}
  </Card>;
}

function Mine() {
  const t = useT('hd');
  const { dateTime, number } = useFormat();
  const search = useSearch();
  const sel = search.get('ticket');
  const q = useQuery({ queryKey: ['hd', 'mine'], queryFn: () => read('/admin/help/tickets?scope=mine'), retry: false });
  if (q.isPending) return <Skeleton label={t('tab.mine')} rows={3} />;
  if (q.error) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const open = q.data.rows.filter((k) => OPEN.includes(k.status)).length;
  return <>
    {sel && <TicketView key={sel} id={sel} onBack={() => go({ ticket: '' })} />}
    <p className="muted small" data-testid="hd-mine-scope">{t('mine.scope', { n: number(q.data.rows.length, { decimals: 0 }), total: number(q.data.total, { decimals: 0 }), open: number(open, { decimals: 0 }) })}</p>
    {!q.data.rows.length ? <EmptyState title={t('noTickets')} message={t('noTicketsBody')} action={<button type="button" className="btn" onClick={() => go({ tab: 'raise' })}><Truncate text={t('raise')} /></button>} /> :
      <ul className="hd-cards" data-testid="hd-mine">{q.data.rows.map((k) => <li key={k.id} className="hd-card" data-testid="hd-ticketrow">
        <button type="button" className="hd-cardbtn" aria-current={String(k.id) === sel ? 'true' : undefined} onClick={() => go({ ticket: k.id })}><span className="actions-row"><strong>{k.ticketNo} · {k.subject}</strong><StatusBadge status={TS[k.status]} label={t(`s.${k.status}`)} size="sm" /></span>
          <span className="muted small">{t(`cat.${k.category}`)} · {dateTime(k.createdAt)}</span></button>
      </li>)}</ul>}
  </>;
}

function Knowledge() {
  const t = useT('hd'); const tf = useT('fin');
  const { number } = useFormat();
  const search = useSearch();
  const sel = search.get('article');
  const term = (search.get('q') ?? '').trim();
  const [text, setText] = useState(term);
  const [err, setErr] = useState(null);
  const q = useQuery({ queryKey: ['hd', 'kb', term], queryFn: () => read(`/admin/help/articles?kind=ARTICLE${term.length >= 2 ? `&q=${encodeURIComponent(term)}` : ''}`), retry: false });
  const a = useQuery({ queryKey: ['hd', 'article', sel], queryFn: () => read(`/admin/help/articles/${sel}`), enabled: Boolean(sel), retry: false });
  const find = () => { const v = text.trim(); if (v && !check(setErr, { 'hd-kbq': v.length < 2 ? t('v.search') : null }, summary(tf))) return; setErr(null); go({ q: v, article: '' }); };
  return <>
    <form className="hd-form hd-search" role="search" noValidate onSubmit={(e) => { e.preventDefault(); find(); }}>
      <FormErrors error={err} labels={{ 'hd-kbq': t('searchKb') }} testid="hd-kb-errors" />
      <Field name="hd-kbq" label={t('searchKb')} error={err}><input id="hd-kbq" name="hd-kbq" type="search" inputMode="search" value={text} onChange={(e) => setText(e.target.value)} maxLength={60} /></Field>
      <button type="submit" className="btn" data-testid="hd-kb-search"><Truncate text={t('search')} /></button>
    </form>
    {sel && (a.isPending ? <Skeleton label={t('article')} rows={4} /> : a.error?.status === 404 ? <Missing title={t('m.article')} body={t('m.articleBody')} back={t('m.backKb')} onBack={() => go({ article: '' })} />
      : a.error ? <ErrorState error={a.error} onRetry={a.refetch} /> : <Card title={a.data.title} subtitle={t('version', { v: a.data.version })} testid="hd-article"><Markdown source={a.data.body} /></Card>)}
    {q.isPending ? <Skeleton label={t('tab.kb')} rows={3} /> : q.error ? <ErrorState error={q.error} onRetry={q.refetch} /> : <>
      <p className="muted small" data-testid="hd-kb-scope">{term ? t('kb.scopeQ', { n: number(q.data.rows.length, { decimals: 0 }), q: term }) : t('kb.scope', { n: number(q.data.rows.length, { decimals: 0 }) })}</p>
      {!q.data.rows.length ? (term
        ? <EmptyState title={t('noKbMatch', { q: term })} message={t('noKbMatchBody')} action={<div className="actions-row"><button type="button" className="btn" onClick={() => { setText(''); go({ q: '' }); }} data-testid="hd-kb-all"><Truncate text={t('allArticles')} /></button><button type="button" className="btn" onClick={() => go({ tab: 'raise', q: '' })}><Truncate text={t('raise')} /></button></div>} />
        : <EmptyState title={t('noKb')} message={t('noKbBody')} action={<button type="button" className="btn" onClick={() => go({ tab: 'raise' })}><Truncate text={t('raise')} /></button>} />) :
        <ul className="hd-cards" data-testid="hd-kb">{q.data.rows.map((x) => <li key={x.id} className="hd-card"><button type="button" className="hd-cardbtn" aria-current={String(x.id) === sel ? 'true' : undefined} onClick={() => go({ article: x.id })}><strong>{x.title}</strong><span className="muted small">{x.module ?? ''}</span></button></li>)}</ul>}
    </>}
  </>;
}

function Releases() {
  const t = useT('hd');
  const q = useQuery({ queryKey: ['hd', 'releases'], queryFn: () => read('/admin/help/releases'), retry: false });
  if (q.isPending) return <Skeleton label={t('tab.releases')} rows={3} />;
  if (q.error) return <ErrorState error={q.error} onRetry={q.refetch} />;
  return !q.data.rows.length ? <EmptyState title={t('noReleases')} message={t('noReleasesBody')} /> : <>{q.data.rows.map((r) => <Card key={r.version} title={`v${r.version}`} testid="hd-release"><Markdown source={r.body} /></Card>)}</>;
}

/** PACK-51: the role guides of the site roles (src/shared/guides/site-roles.js), in the person's language; ?role=SE&task=dpr opens one task. */
function Guides() {
  const t = useT('hd');
  const lang = useLang();
  const search = useSearch();
  const fromTask = Object.keys(TASKS).includes(search.get('task') ?? '') ? search.get('task') : null;
  const role = ROLES.find((r) => r.code === search.get('role')) ?? ROLES.find((r) => fromTask && r.tasks.includes(fromTask)) ?? ROLES[0];
  const taskId = fromTask && role.tasks.includes(fromTask) ? fromTask : null;
  const task = taskId ? TASKS[taskId] : null;
  return <Card title={t('guide.title')} testid="hd-guides">
    <p className="muted small">{t('guide.intro')}{lang !== 'en' ? ` ${t('guide.review')}` : ''}</p>
    <Field name="hd-guide-role" label={t('guide.role')}>
      <select value={role.code} onChange={(e) => go({ role: e.target.value, task: '' })} data-testid="hd-guide-role">{ROLES.map((r) => <option key={r.code} value={r.code}>{inLang(r.name, lang)}</option>)}</select>
    </Field>
    <ol className="hd-links" data-testid="hd-guide-tasks">{role.tasks.map((id) => <li key={id}><a href={`/help?tab=guide&role=${role.code}&task=${id}`} aria-current={id === taskId ? 'true' : undefined} onClick={(e) => { e.preventDefault(); go({ role: role.code, task: id }); }}>{inLang(TASKS[id].title, lang)}</a></li>)}</ol>
    {!task ? <p className="muted small">{t('guide.none')}</p> : <section aria-labelledby="hd-guide-task" data-testid="hd-guide-task">
      <h3 id="hd-guide-task" className="hd-h"><Truncate lines={2} text={inLang(task.title, lang)} /></h3>
      <ol>{(task.steps[lang] ?? task.steps.en).map((step) => <li key={step}>{step}</li>)}</ol>
      <a className="btn" href={task.route} onClick={(e) => { e.preventDefault(); navigateTo(task.route); }} data-testid="hd-guide-open">{t('guide.open')}</a>
    </section>}
  </Card>;
}

export function HelpCenter() {
  const t = useT('hd');
  const search = useSearch();
  usePageTitle(t('title'));
  const ctx = useQuery({ queryKey: ['hd', 'options'], queryFn: () => read('/admin/help/options'), retry: false });
  const tabs = ['raise', 'mine', 'kb', 'guide', 'releases'];
  const tab = tabs.includes(search.get('tab')) ? search.get('tab') : 'raise';
  return <section aria-labelledby="hd-h" data-testid="hd-page" className="admin-page fin-page fin-masters adm-hd">
    <PageHeader id="hd-h" title={t('title')} subtitle={t('subtitle')} />
    <div data-testid="hd-tabs"><Tabs prefix="hd" label={t('title')} tabs={tabs.map((k) => [k, t(`tab.${k}`)])} value={tab} onChange={(k) => go({ tab: k === 'raise' ? '' : k, ticket: '', article: '', role: '', task: '', q: '' })} /></div>
    <div id="hd-panel" role="tabpanel" aria-labelledby={`hd-tab-${tab}`}>
      {ctx.error?.status === 403 ? <NoPermission what={t('title')} permission="hd.ticket.raise" /> : ctx.error ? <ErrorState error={ctx.error} onRetry={ctx.refetch} /> : <>
        {tab === 'raise' && <Raise />}
        {tab === 'mine' && <Mine />}
        {tab === 'kb' && <Knowledge />}
        {tab === 'guide' && <Guides />}
        {tab === 'releases' && <Releases />}
      </>}
    </div>
  </section>;
}
