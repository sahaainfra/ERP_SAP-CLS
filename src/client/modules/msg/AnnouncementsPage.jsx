import CollectionTable from '../core/components/CollectionTable.jsx';
import '../core/pages/setup.css';
import Truncate from '../../platform/design/Truncate.jsx';
import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, Skeleton } from '../../platform/feedback/states.jsx';
import { formatDateTime } from '../../platform/format.js';
import { comm } from '../../platform/messages/Comm.jsx';
import { can, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';
import './AnnouncementsPage.css';

const aRecipientsFields = [
  { key: 'name', label: 'announcements.person' },
  { key: 'readAt', label: 'announcements.readIst', type: 'date' },
  { key: 'confirmedAt', label: 'announcements.confirmedIst', type: 'date' },
  { key: 'score', label: 'announcements.quiz', type: 'number' },
];
const noQuizFields = aRecipientsFields.slice(0, 3);


// Announcements (part 05.04, FR-04): what was announced to the person (read when opened, confirmed with an optional quiz) and what they announced (recipients, read and confirmed percentages, who has not read it).
// Which announcements (for me, sent by me, all), the status, the page and the open announcement live in the address, so a reload, a shared link or Back shows the same list. Opening one adds a step to the history:
// Back closes it. The server filters and pages (limit and offset) and its total is for the whole filtered list; times are India time. A refresh that fails keeps the last list on screen and says how old it is.
const PAGE = 25;
const STATUS = { DRAFT: 'DRAFT', SCHEDULED: 'IN_REVIEW', PUBLISHED: 'COMPLETED', EXPIRED: 'DRAFT', CANCELLED: 'REJECTED' };
const VIEWS = ['received', 'sent', 'all'];
const fromUrl = () => {
  const s = new URLSearchParams(window.location.search);
  return {
    view: VIEWS.includes(s.get('view')) ? s.get('view') : 'received',
    status: STATUS[s.get('status')] ? s.get('status') : '',
    page: Math.max(1, Number.parseInt(s.get('page') ?? '1', 10) || 1),
    a: /^\d+$/.test(s.get('a') ?? '') ? Number(s.get('a')) : null,
  };
};
const toUrl = (f) => {
  const s = new URLSearchParams();
  if (f.view !== 'received') s.set('view', f.view);
  if (f.status) s.set('status', f.status);
  if (f.page > 1) s.set('page', String(f.page));
  if (f.a) s.set('a', String(f.a));
  const search = s.toString();
  return `${window.location.pathname}${search ? `?${search}` : ''}`;
};
// one key per request body: pressing the button again after a lost answer repeats the same request and the server answers it once
const useKey = () => { const k = useRef({ body: '', key: '' }); return (body) => { if (k.current.body !== body) k.current = { body, key: globalThis.crypto.randomUUID() }; return k.current.key; }; };

function Detail({ id, session, onClose }) {
  const t = useT('msg');
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['comm', 'announcement', id], queryFn: async () => { const a = await comm.announcement(id); if (a.mine && !a.mine.readAt && a.status === 'PUBLISHED') return comm.readAnnouncement(id).then((r) => { qc.invalidateQueries({ queryKey: ['comm', 'announcements'] }); return { ...a, mine: r.mine }; }).catch(() => a); return a; }, retry: false });
  const [answers, setAnswers] = useState([]);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState('');
  const [notice, setNotice] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState('');
  const heading = useRef(null);
  const noticeRef = useRef(null);
  const keyOf = useKey();
  useEffect(() => { setAnswers([]); setResult(null); setError(null); setNotice(''); setCancelling(false); setReason(''); setReasonError(''); }, [id]);
  useEffect(() => { if (q.data) heading.current?.focus(); }, [q.data?.id]);
  useEffect(() => { if (notice) noticeRef.current?.focus(); }, [notice]);
  if (q.isPending) return <section className="card" data-testid="announcement"><Skeleton label={t('announcements.loadingTheAnnouncement')} rows={3} /></section>;
  if (q.isError) return <section className="card" data-testid="announcement"><ErrorState error={q.error} onRetry={q.refetch} /></section>;
  const a = q.data;
  const refresh = () => { qc.invalidateQueries({ queryKey: ['comm'] }); };
  const act = async (name, fn, done) => {
    if (busy) return;
    setError(null); setNotice(''); setBusy(name);
    try { const r = await fn(); done?.(r); refresh(); } catch (e) { setError(e?.status ? errorInfo(e) : { form: t('announcements.notSent') }); } finally { setBusy(''); }
  };
  const confirm = () => act('confirm', () => comm.confirmAnnouncement(id, answers, keyOf(`confirm-${id}-${JSON.stringify(answers)}`)), (r) => { setResult(r); if (r.passed) setNotice(t('announcements.confirmedNotice')); });
  const publish = () => act('publish', () => comm.publishAnnouncement(id, keyOf(`publish-${id}`)), (r) => setNotice(r.status === 'SCHEDULED' ? t('announcements.scheduledNotice', { at: formatDateTime(r.publishAt) }) : t('announcements.publishedNotice')));
  // the reason is asked on the page (not in a browser prompt), checked before sending, and kept when the request fails
  const cancel = () => {
    const why = reason.trim();
    if (why.length < 5) { setReasonError(t('announcements.cancelReasonShort')); return; }
    setReasonError('');
    act('cancel', () => comm.cancelAnnouncement(id, why, keyOf(`cancel-${id}-${why}`)), () => { setCancelling(false); setReason(''); setNotice(t('announcements.cancelledNotice', { title: a.title })); });
  };
  const mineSender = a.sender.username === session.user;
  const quizDone = a.quiz.length === 0 || answers.filter((x) => x !== undefined).length >= a.quiz.length;
  return (
    <article className="card an-detail" aria-labelledby="an-title" data-testid="announcement">
      <div className="an-detail-head">
        <h2 id="an-title" tabIndex={-1} ref={heading}>{a.title}</h2>
        <button type="button" className="btn" onClick={onClose} data-testid="an-close"><Truncate text={t('announcements.close')} /></button>
      </div>
      <p className="muted small">{t('announcements.from', { name: a.sender.name ?? '' })} · <StatusBadge status={STATUS[a.status]} label={t(`announcements.status${a.status}`)} />{a.publishedAt ? ` · ${t('announcements.publishedOn', { at: formatDateTime(a.publishedAt) })}` : ''}{a.publishAt && a.status === 'SCHEDULED' ? ` · ${t('announcements.goesOutOn', { at: formatDateTime(a.publishAt) })}` : ''}{a.expiresAt ? ` · ${t('announcements.expiresOn', { at: formatDateTime(a.expiresAt) })}` : ''}</p>
      <p className="an-body" data-testid="an-body">{a.body}</p>
      {notice && <p role="status" className="notice" tabIndex={-1} ref={noticeRef} data-testid="an-notice">{notice}</p>}
      {a.mine && a.requireConfirmation && (
        a.mine.confirmedAt ? <p role="status" className="notice" data-testid="an-confirmed">{t('announcements.youConfirmedThisOn', { confirmedAt: formatDateTime(a.mine.confirmedAt) })}{a.mine.score !== null ? ` ${t('announcements.quizScore', { score: a.mine.score, of: a.quiz.length })}` : ''}.</p> : a.status === 'PUBLISHED' && (
          <fieldset className="card" data-testid="an-confirm"><legend>{t('announcements.pleaseConfirmThatYou')}</legend>
            {a.quiz.map((qz, k) => (
              <div key={k} role="radiogroup" aria-label={qz.q} className="an-quiz"><p><strong>{k + 1}. {qz.q}</strong></p>
                {qz.options.map((o, i) => <label key={i} className="field field-inline"><span>{o}</span><input type="radio" name={`q${k}`} checked={answers[k] === i} onChange={() => { const n = [...answers]; n[k] = i; setAnswers(n); }} data-testid={`an-q${k}-${i}`} /></label>)}</div>
            ))}
            {result && !result.passed && <p className="field-error" role="alert" data-testid="an-wrong">{t('announcements.ofRightReadIt', { score: result.score ?? '', of: result.of ?? '' })}</p>}
            {!quizDone && <p className="muted small" id="an-quiz-hint">{t('announcements.answerEveryQuestion')}</p>}
            <button type="button" className="btn btn-primary" onClick={confirm} disabled={!quizDone || Boolean(busy)} aria-busy={busy === 'confirm'} aria-describedby={quizDone ? undefined : 'an-quiz-hint'} data-testid="an-confirm-go">{busy === 'confirm' ? t('announcements.sending') : a.quiz.length ? t('announcements.checkMyAnswersAnd') : t('announcements.iHaveReadAnd')}</button>
          </fieldset>
        )
      )}
      {(mineSender || a.recipients) && a.stats && (
        <section aria-labelledby="an-stats-title" data-testid="an-stats"><h3 id="an-stats-title">{t('announcements.delivery')}</h3>
          <dl className="an-totals">
            <div><dt>{t('announcements.recipients')}</dt><dd data-testid="an-stat-recipients">{a.stats.recipients}</dd></div>
            <div><dt>{t('announcements.read')}</dt><dd data-testid="an-stat-read">{t('announcements.countPercent', { n: a.stats.read, percent: a.stats.readPercent })}</dd></div>
            {a.requireConfirmation && <div><dt>{t('announcements.confirmed')}</dt><dd data-testid="an-stat-confirmed">{t('announcements.countPercent', { n: a.stats.confirmed, percent: a.stats.confirmedPercent })}</dd></div>}
          </dl>
          {a.recipients && <CollectionTable t={t} title={t('announcements.recipients')} rows={a.recipients}
            fields={a.quiz.length ? aRecipientsFields : noQuizFields} className="grid">
            {(r) => <tr key={r.username} data-testid="an-recipient"><th scope="row" data-label={t('announcements.person')}>{r.name}</th><td data-label={t('announcements.read')}>{r.readAt ? formatDateTime(r.readAt) : t('announcements.notYet')}</td><td data-label={t('announcements.confirmed')}>{r.confirmedAt ? formatDateTime(r.confirmedAt) : '—'}</td>{a.quiz.length > 0 && <td data-label={t('announcements.quiz')}>{r.score !== null ? t('announcements.quizTries', { score: r.score, of: a.quiz.length, tries: r.attempts }) : '—'}</td>}</tr>}
          </CollectionTable>}
          {mineSender && (
            <>
              {cancelling && (
                <div role="group" aria-labelledby="an-cancel-title" className="an-cancel" data-testid="an-cancel-panel">
                  <h4 id="an-cancel-title">{t('announcements.cancelTitle')}</h4>
                  <label className="field"><span>{t('announcements.cancelReason')}</span><textarea rows="2" maxLength={300} value={reason} aria-invalid={reasonError ? true : undefined} aria-describedby={reasonError ? 'an-cancel-error' : undefined} onChange={(e) => setReason(e.target.value)} data-testid="an-cancel-reason" /></label>
                  {reasonError && <p className="field-error" id="an-cancel-error" role="alert" data-testid="an-cancel-error">{reasonError}</p>}
                  <div className="actions"><button type="button" className="btn btn-danger" onClick={cancel} disabled={Boolean(busy)} aria-busy={busy === 'cancel'} data-testid="an-cancel-confirm">{busy === 'cancel' ? t('announcements.cancelling') : t('announcements.confirmCancel')}</button><button type="button" className="btn" onClick={() => { setCancelling(false); setReasonError(''); }}><Truncate text={t('announcements.keepIt')} /></button></div>
                </div>
              )}
              <div className="actions">
                {a.status === 'DRAFT' && <button type="button" className="btn btn-primary" onClick={publish} disabled={Boolean(busy)} aria-busy={busy === 'publish'} data-testid="an-publish">{busy === 'publish' ? t('announcements.sending') : a.publishAt ? t('announcements.scheduleIt') : t('announcements.publish')}</button>}
                {['PUBLISHED', 'SCHEDULED'].includes(a.status) && !cancelling && <button type="button" className="btn" onClick={() => setCancelling(true)} data-testid="an-cancel"><Truncate text={t('announcements.cancelIt')} /></button>}
              </div>
            </>
          )}
        </section>
      )}
      {error?.form && <p className="field-error" role="alert" data-testid="an-error">{error.form}{error.correlationId && <>{' '}{t('announcements.correlationId')}{' '}<code>{error.correlationId}</code>)</>}</p>}
    </article>
  );
}

export default function AnnouncementsPage({ session }) {
  const t = useT('msg');
  usePageTitle(t('announcements.announcements'));
  const mayAnnounce = can(session, 'msg.announcement.send');
  const mayAll = can(session, 'msg.comm.view_all');
  const allowed = (f) => (f.view === 'sent' && !mayAnnounce) || (f.view === 'all' && !mayAll) ? { ...f, view: 'received' } : f;
  const [f, setF] = useState(() => allowed(fromUrl()));
  const pushed = useRef(false);
  // the address follows the list (replace: a filter is not a step of Back); opening an announcement is a step (push)
  useEffect(() => { if (toUrl(f) !== `${window.location.pathname}${window.location.search}`) window.history.replaceState(null, '', toUrl(f)); }, [f]);
  useEffect(() => { const back = () => { pushed.current = false; setF(allowed(fromUrl())); }; window.addEventListener('popstate', back); return () => window.removeEventListener('popstate', back); }, []);
  const q = useQuery({
    queryKey: ['comm', 'announcements', f.view, f.status, f.page],
    queryFn: () => comm.announcements({ view: f.view, status: f.status, limit: PAGE, offset: (f.page - 1) * PAGE }),
    placeholderData: (p) => p,
    retry: false,
  });
  const change = (p) => setF((cur) => ({ ...cur, page: 1, a: null, ...p }));
  const choose = (id) => { window.history.pushState(null, '', toUrl({ ...f, a: id })); pushed.current = true; setF({ ...f, a: id }); };
  const close = () => { if (pushed.current) window.history.back(); else setF({ ...f, a: null }); };
  const total = q.data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE));
  // a page past the end (rows went away, or an old link) moves to the last page there is
  useEffect(() => { if (q.data && !q.isPlaceholderData && f.page > pages) setF((cur) => ({ ...cur, page: pages })); }, [q.data, pages]);
  const asOf = q.dataUpdatedAt ? formatDateTime(new Date(q.dataUpdatedAt).toISOString()) : '';
  const offline = q.fetchStatus === 'paused' || (q.isError && q.error?.status === 0);
  const status = offline ? t('announcements.offline', { at: asOf }) : q.isError ? t('announcements.stale', { at: asOf }) : q.isFetching ? t('announcements.updating') : t('announcements.asOf', { at: asOf });
  const rows = q.data?.rows ?? [];
  const first = (f.page - 1) * PAGE + 1;
  const tabs = [['received', t('announcements.forMe')], ...(mayAnnounce ? [['sent', t('announcements.sentByMe')]] : []), ...(mayAll ? [['all', t('announcements.all')]] : [])];
  const newButton = (testid) => (mayAnnounce ? <button type="button" className="btn btn-primary" onClick={() => navigateTo('/collab/announcements/new')} data-testid={testid}><Truncate text={t('announcements.newAnnouncement')} /></button> : null);
  return (
    <section data-setup-page="" aria-labelledby="ann-title" data-testid="announcements">
      <PageHeader id="ann-title" title={t('announcements.announcements')} actions={newButton('an-new')} />
      <div className="an-views" role="group" aria-label={t('announcements.whichAnnouncements')}>
        {tabs.map(([k, l]) => <button key={k} type="button" aria-pressed={f.view === k} className={`lr-chip${f.view === k ? ' is-on' : ''}`} onClick={() => change({ view: k })} data-testid={`an-tab-${k}`}>{l}{k === 'received' && f.view === 'received' && q.data?.unread ? ` ${t('announcements.unreadCount', { n: q.data.unread })}` : ''}</button>)}
      </div>
      <div className="an-filters">
        <label className="field"><span>{t('announcements.status')}</span>
          <select value={f.status} onChange={(e) => change({ status: e.target.value })} data-testid="an-status">
            <option value="">{t('announcements.allStatuses')}</option>
            {Object.keys(STATUS).map((k) => <option key={k} value={k}>{t(`announcements.status${k}`)}</option>)}
          </select>
        </label>
        {f.status && <button type="button" className="btn" onClick={() => change({ status: '' })} data-testid="an-clear"><Truncate text={t('announcements.clearFilter')} /></button>}
      </div>
      <p className="muted small" role="status" data-testid="an-status-line">{t(`announcements.scope_${f.view}`)}{f.status ? ` ${t('announcements.scopeStatus', { status: t(`announcements.status${f.status}`) })}` : ''}{q.data ? ` ${status}` : ''}{' '}{q.data && (q.isError || offline) && <button type="button" className="btn btn-small" onClick={() => q.refetch()} data-testid="an-retry"><Truncate text={t('announcements.tryAgain')} /></button>}</p>
      {q.isError && !q.data && <ErrorState error={q.error} onRetry={q.refetch} />}
      {q.isPending && <Skeleton label={t('announcements.loadingAnnouncements')} rows={3} />}
      {q.data && (
        <dl className="an-totals" data-testid="an-totals" aria-label={t('announcements.totals')}>
          <div><dt>{t('announcements.totalLabel')}</dt><dd data-testid="an-total">{total}</dd></div>
          {f.view === 'received' && <div><dt>{t('announcements.unread')}</dt><dd data-testid="an-unread">{q.data.unread ?? 0}</dd></div>}
          <div><dt>{t('announcements.shownLabel')}</dt><dd data-testid="an-shown">{rows.length ? t('announcements.shownRange', { from: first, to: first + rows.length - 1, total }) : '0'}</dd></div>
        </dl>
      )}
      {q.data && (rows.length === 0 ? (
        <EmptyState title={t('announcements.noAnnouncements')} message={f.status ? t('announcements.noneWithStatus') : f.view === 'received' ? t('announcements.nothingHasBeenAnnounced') : t('announcements.nothingHereYet')} action={f.status ? <button type="button" className="btn" onClick={() => change({ status: '' })} data-testid="an-clear-empty"><Truncate text={t('announcements.clearFilter')} /></button> : newButton('an-new-empty')} />
      ) : (
        <>
          <div className="table-wrap" tabIndex={0} role="region" aria-label={t('announcements.announcements')} aria-busy={q.isFetching}><table className="grid"><thead><tr><th>{t('announcements.title')}</th><th>{t('announcements.from2')}</th><th>{t('announcements.status')}</th><th>{t('announcements.publishedIst')}</th><th>{f.view === 'received' ? t('announcements.me') : t('announcements.delivery')}</th></tr></thead>
            <tbody>{rows.map((r) => {
              const unread = !r.mine?.readAt && r.status === 'PUBLISHED' && f.view === 'received';
              return (
                <tr key={r.id} className={f.a === r.id ? 'is-selected' : ''} data-testid="an-row">
                  <th scope="row" data-label={t('announcements.title')}><button type="button" className="link-button" onClick={() => choose(r.id)} aria-current={f.a === r.id ? 'true' : undefined} data-testid="an-open">{unread && <span aria-hidden="true">● </span>}{r.title}{unread && <span className="sr-only"> ({t('announcements.unread')})</span>}</button></th>
                  <td data-label={t('announcements.from2')}>{r.sender.name}</td>
                  <td data-label={t('announcements.status')}><StatusBadge status={STATUS[r.status]} label={t(`announcements.status${r.status}`)} /></td>
                  <td data-label={t('announcements.published')}>{r.publishedAt ? formatDateTime(r.publishedAt) : r.status === 'SCHEDULED' && r.publishAt ? t('announcements.goesOutOn', { at: formatDateTime(r.publishAt) }) : '—'}</td>
                  <td data-label={f.view === 'received' ? 'Me' : 'Delivery'}>{f.view === 'received' ? (r.mine?.confirmedAt ? t('announcements.confirmed') : r.mine?.readAt ? (r.requireConfirmation ? t('announcements.readToConfirm') : t('announcements.read')) : t('announcements.unread')) : r.requireConfirmation ? t('announcements.readAndConfirmed', { read: r.stats.readPercent, confirmed: r.stats.confirmedPercent }) : t('announcements.readPercent', { read: r.stats.readPercent })}</td>
                </tr>
              );
            })}</tbody></table></div>
          {pages > 1 && (
            <nav className="actions an-pages" aria-label={t('announcements.pages')}>
              <button type="button" className="btn" disabled={f.page <= 1} onClick={() => setF({ ...f, page: f.page - 1, a: null })} data-testid="an-prev"><Truncate text={t('announcements.newer')} /></button>
              <span data-testid="an-page">{t('announcements.pageOf', { page: f.page, pages })}</span>
              <button type="button" className="btn" disabled={f.page >= pages} onClick={() => setF({ ...f, page: f.page + 1, a: null })} data-testid="an-next"><Truncate text={t('announcements.older')} /></button>
            </nav>
          )}
        </>
      ))}
      {f.a && <Detail id={f.a} session={session} onClose={close} />}
    </section>
  );
}
