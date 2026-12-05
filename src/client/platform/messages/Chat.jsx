import { Fragment, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import Icon from '../design/Icon.jsx';
import StatusBadge from '../design/StatusBadge.jsx';
import { EmptyState, QueryError, Skeleton } from '../feedback/states.jsx';
import { formatDate, formatDateTime, formatINR } from '../format.js';
import { connectionState, onConnectionState, useLiveRefresh } from '../realtime/socket.js';
import SecureConversation from '../secure/SecureConversation.jsx';
import { fetchFileUrl } from '../../modules/core/api/index.js';
import { api } from '../api/index.js';
import { markDelivered, sendTyping, useOutbox, useCalls, useConversation, useConversations, useFeatureActions, useMessageActions, useMessages, usePeople, uploadToConversation } from './api.js';
import { ActionChips, ActionPanel, EscalatePanel, InstructionBadge, InstructionForm } from './Comm.jsx';
import { can } from '../../modules/core/pages/ui.jsx';
import { Gallery, PinsBar, PresenceLine, Privacy, ReceiptDetails, SearchFilters, SearchResults, StarredList, Ticks, TypingLine, VoicePlayer, useTyping } from './Features.jsx';
import { useT } from '../i18n/index.js';
import { useFlagOn } from '../shell/api.js';
import Thread from './Thread.jsx';
import { compressImage, voiceExtension, voiceMime } from './media.js';

// The parts of the Messages app (part 05.01) that the page and the mini chat windows share: the conversation list, a conversation (bubbles, date separators, replies, reactions, record cards, files, voice notes,
// composer with mentions, emoji and a record picker, drafts) and its details (members, shared files, linked records, my settings). Nothing here decides who may see what: the server does, for every call.
export const EMOJI = ['👍', '❤️', '😂', '😮', '🙏', '✅'];
export const VIEWS = [['all', 'All'], ['unread', 'Unread'], ['TEAM', 'Teams'], ['PROJECT', 'Projects'], ['SITE', 'Sites'], ['DEPARTMENT', 'Departments'], ['RECORD', 'ERP-linked'], ['important', 'Important'], ['escalated', 'Escalated'], ['pinned', 'Pinned'], ['starred', 'Starred'], ['archived', 'Archived']];
const errorText = (e) => `${e?.message ?? 'Something went wrong'}${e?.correlationId ? ` (Correlation ID: ${e.correlationId})` : ''}`;
const draftKey = (user, id) => `erp.msg.draft.${user}.${id}`;
const lsGet = (k) => { try { return localStorage.getItem(k) ?? ''; } catch { return ''; } };
const lsSet = (k, v) => { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch { /* the draft lasts for this page view */ } };
const dayKey = (iso) => new Date(Date.parse(iso) + 5.5 * 3_600_000).toISOString().slice(0, 10);
const timeOf = (iso) => new Date(Date.parse(iso) + 5.5 * 3_600_000).toISOString().slice(11, 16);
const Mentions = ({ text }) => text.split(/((?:^|(?<=[^\w@]))@[A-Za-z0-9._-]{2,40})/g).map((p, i) => (/^@/.test(p) ? <strong key={i} className="msg-mention">{p}</strong> : <Fragment key={i}>{p}</Fragment>));

// ---- the list ----
export function ConversationList({ activeId, onOpen, filters, setFilters, session }) {
  const t = useT('plat');
  const q = useConversations(filters.view === 'starred' ? { ...filters, view: 'all' } : filters);
  const [sf, setSf] = useState({ sender: '', from: '', to: '', kind: '' });
  useLiveRefresh(session?.user ? [`user:${session.user}`] : [], [['msg']]);
  const d = q.data;
  return (
    <div className="msg-list" data-testid="msg-list">
      <form role="search" aria-label={t('chat.searchConversations')} onSubmit={(e) => e.preventDefault()} className="msg-search">
        <label className="sr-only" htmlFor="msg-q">{t('chat.searchConversationsByName')}</label>
        <input id="msg-q" type="search" placeholder={t('chat.searchConversations')} value={filters.q ?? ''} onChange={(e) => setFilters({ ...filters, q: e.target.value })} />
      </form>
      <div className="toolbar" role="group" aria-label={t('chat.show')}>
        {VIEWS.map(([k]) => <button key={k} type="button" className={`lr-chip${filters.view === k ? ' is-on' : ''}`} aria-pressed={filters.view === k} onClick={() => setFilters({ ...filters, view: k })}>{t(`chat.view.${k}`)}{k === 'unread' && d?.counts.unread ? ` (${d.counts.unread})` : ''}</button>)}
      </div>
      {d && filters.view !== 'starred' && <p className="muted small msg-totals" role="status" data-testid="msg-totals">{t('chat.totals', { all: d.counts.all, unread: d.counts.unread })}{d.total > d.rows.length ? ` ${t('chat.firstShown', { shown: d.rows.length, total: d.total })}` : ''}</p>}
      <SearchFilters filters={sf} setFilters={setSf} />
      {filters.view === 'starred' ? <StarredList onOpen={onOpen} /> : <SearchResults filters={{ q: filters.q, ...sf }} onOpen={onOpen} />}
      {filters.view !== 'starred' && q.isPending && <Skeleton label={t('chat.loadingConversations')} rows={4} />}
      {filters.view !== 'starred' && q.isError && <QueryError error={q.error} what="the conversations" permission="" onRetry={q.refetch} />}
      <Privacy />
      {filters.view !== 'starred' && d && d.rows.length === 0 && <EmptyState compact title={filters.q || filters.view !== 'all' ? t('chat.noConversationMatches') : t('chat.noConversationsYet')} message={filters.view === 'all' && !filters.q ? t('chat.startOneWithThe') : t('chat.tryAnotherFilter')} />}
      {filters.view !== 'starred' && d && d.rows.length > 0 && (
        <ul className="msg-rows" aria-label={t('chat.conversations')}>
          {d.rows.map((c) => (
            <li key={c.id}>
              <button type="button" className={`msg-row${activeId === c.id ? ' is-active' : ''}`} aria-current={activeId === c.id ? 'true' : undefined} onClick={() => onOpen(c.id)} data-testid={`conv-${c.id}`}>
                <span className="msg-avatar" aria-hidden="true">{c.title.slice(0, 1).toUpperCase()}</span>
                <span className="msg-row-main">
                  <span className="msg-row-top"><strong>{c.secure && <span className="msg-lock" title={t('chat.secureConversationEndTo')} data-testid="secure-label"><Icon name="erp.action.lock" size={14} /><span className="sr-only">{t('chat.secureConversation')}{' '}</span></span>}{c.title}</strong><span className="muted small">{c.last ? formatListTime(c.last.at) : ''}</span></span>
                  <span className="msg-row-bottom"><span className="msg-preview">{c.last ? `${!c.last.sender || c.last.sender === c.title ? '' : `${c.last.sender}: `}${c.last.excerpt}` : t('chat.noMessagesYet')}</span>
                    {c.pinned && <Icon name="erp.action.pin" size={14} />}{c.muted && <span className="muted small" title={t('chat.muted2')}>{t('chat.muted')}</span>}
                    {c.unread > 0 && <span className="op-count" aria-label={`${c.unread} unread`} data-testid={`unread-${c.id}`}>{c.unread}</span>}</span>
                  <span className="muted small">{c.secure ? t('chat.secureEndToEnd') : t(`chat.type.${c.type}`)}{c.readOnly ? ` · ${c.channel ?? 'read only'}` : ''}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
const formatListTime = (iso) => (dayKey(iso) === dayKey(new Date().toISOString()) ? timeOf(iso) : formatDate(iso));

// ---- a message ----
export function Card({ l, messageId }) {
  const t = useT('plat');
  const qc = useQueryClient();
  const [deciding, setDeciding] = useState(null); // PACK-41: 'reject' while the reason is typed
  const [why, setWhy] = useState('');
  const [state, setState] = useState({ busy: false, error: null, done: null });
  const decide = async (action) => {
    setState({ busy: true, error: null, done: null });
    try {
      await api.post(`/msg/messages/${messageId}/approval`, { entity: l.entity, id: l.id, action, ...(action === 'reject' ? { comment: why } : {}) }, { headers: { 'idempotency-key': globalThis.crypto.randomUUID() } });
      setState({ busy: false, error: null, done: action }); setDeciding(null);
      qc.invalidateQueries({ queryKey: ['msg'] });
    } catch (e) { setState({ busy: false, error: e, done: null }); }
  };
  if (l.restricted) return <div className="msg-card is-restricted" data-testid="record-card" data-restricted="true"><Icon name="erp.action.lock" size={16} />{' '}{t('chat.restrictedRecord')}</div>;
  const link = (
    <a className="msg-card" href={l.route ?? '#'} data-testid="record-card" data-restricted="false" onClick={(e) => { if (l.route) { e.preventDefault(); window.history.pushState(null, '', l.route); window.dispatchEvent(new PopStateEvent('popstate')); } }}>
      <span className="muted small">{l.typeLabel}</span> <strong>{l.label}</strong>{l.status && <> <StatusBadge status={l.status} /></>}{l.amount && <> <span className="num">{formatINR(l.amount)}</span></>}
    </a>
  );
  if (!l.approval && !state.done) return link;
  return (
    <div className="msg-card-wrap" data-testid="record-card-approval">
      {link}
      {state.done ? <p className="muted small" role="status" data-testid="card-decided">{state.done === 'approve' ? t('card.approved') : t('card.rejected')}</p> : (
        <div className="msg-card-actions">
          <span className="muted small">{t('card.waitsForYou', { step: l.approval.step })}</span>
          {deciding === 'reject' ? (
            <form onSubmit={(e) => { e.preventDefault(); decide('reject'); }} className="msg-card-reject">
              <label className="field"><span>{t('card.whyReject')}</span><input value={why} onChange={(e) => setWhy(e.target.value)} minLength={5} required data-testid="card-reject-why" /></label>
              <button type="submit" className="btn btn-small btn-danger" disabled={state.busy || why.trim().length < 5} data-testid="card-reject-confirm">{t('card.reject')}</button>
              <button type="button" className="btn btn-small" onClick={() => setDeciding(null)}>{t('chat.cancel')}</button>
            </form>
          ) : <>
            <button type="button" className="btn btn-small btn-primary" disabled={state.busy} onClick={() => decide('approve')} data-testid="card-approve">{t('card.approve')}</button>
            <button type="button" className="btn btn-small" disabled={state.busy} onClick={() => setDeciding('reject')} data-testid="card-reject">{t('card.reject')}</button>
          </>}
        </div>
      )}
      {state.error && <p className="field-error" role="alert">{errorText(state.error)}</p>}
    </div>
  );
}
function FileChip({ f }) {
  const t = useT('plat');
  const open = async () => { const w = window.open('', '_blank'); try { const link = await fetchFileUrl(f.id, {}); if (w) w.location.href = link.url; } catch { w?.close(); } };
  return <button type="button" className="msg-file" onClick={open} data-testid="msg-file"><Icon name="erp.action.attach" size={14} /> {f.name} <span className="muted small">{Math.max(1, Math.round(f.size / 1024))}{' '}{t('chat.kb')}</span></button>;
}
function Bubble({ m, actions, fx, onReply, readOnly, forwardTargets, highlight, session, grouped = false }) {
  const t = useT('plat');
  const [panel, setPanel] = useState(null); // 'instruction' | 'action' (part 05.04)
  const [edit, setEdit] = useState(null);
  const [who, setWho] = useState(false);
  const [menu, setMenu] = useState(false);
  const [error, setError] = useState(null);
  const run = async (fn) => { setError(null); try { await fn(); setEdit(null); setMenu(false); } catch (e) { setError(e); } };
  if (m.kind === 'SYSTEM') return <li className="msg-system" data-testid="msg-system"><span>{m.body}</span></li>;
  return (
    <li className={`msg-bubble${m.mine ? ' is-mine' : ''}${m.deleted ? ' is-deleted' : ''}${highlight ? ' is-highlight' : ''}${grouped ? ' is-grouped' : ''}`} id={`msg-${m.id}`} data-testid="msg" data-id={m.id}>
      {!m.mine && !grouped && <strong className="msg-sender">{m.sender.name}</strong>}
      {m.forwarded && <span className="muted small" data-testid="msg-forwarded">{t('chat.forwarded')}</span>}
      {m.replyTo && <blockquote className="msg-quote"><strong>{m.replyTo.sender.name}</strong> {m.replyTo.excerpt}</blockquote>}
      {m.deleted ? <p className="muted"><em>{t('chat.messageDeleted')}</em></p> : edit !== null ? (
        <form onSubmit={(e) => { e.preventDefault(); run(() => actions.edit.mutateAsync({ id: m.id, body: edit })); }}>
          <label className="sr-only" htmlFor={`edit-${m.id}`}>{t('chat.editYourMessage')}</label>
          <textarea id={`edit-${m.id}`} rows="2" value={edit} onChange={(e) => setEdit(e.target.value)} maxLength={4000} />
          <div className="actions"><button className="btn btn-primary btn-small" type="submit">{t('chat.save')}</button><button className="btn btn-small" type="button" onClick={() => setEdit(null)}>{t('chat.cancel')}</button></div>
        </form>
      ) : <>
        {m.kind === 'VOICE' && m.attachments[0] && <VoicePlayer m={m} />}
        {m.body && <p className="msg-text"><Mentions text={m.body} /></p>}
        {m.kind !== 'VOICE' && m.attachments.map((f) => <FileChip key={f.id} f={f} />)}
        {m.links.map((l, i) => <Card key={i} l={l} messageId={m.id} />)}
        {m.instruction && <InstructionBadge m={m} />}
        {m.actions?.length > 0 && <ActionChips list={m.actions} />}
        {m.readOnly && m.subject && <p className="muted small">{m.subject}</p>}
      </>}
      <span className="msg-meta muted small">{m.starred && <span aria-label={t('chat.starred')} title={t('chat.starred')}>★ </span>}{m.pinned && <span aria-label={t('chat.pinned')} title={t('chat.pinned')}>📌 </span>}{timeOf(m.createdAt)}{m.editedAt ? " " + t('chat.edited') : ''}{m.readOnly ? ` · ${m.channel} ${m.direction === 'IN' ? 'received' : String(m.deliveryStatus).toLowerCase()}` : ''} {m.mine && !m.deleted && <Ticks receipt={m.receipt} onClick={() => setWho(!who)} />}</span>
      {who && <ReceiptDetails messageId={m.id} />}
      {!m.deleted && m.reactions.length > 0 && <span className="msg-reactions">{m.reactions.map((r) => <button key={r.emoji} type="button" className={`lr-chip${r.mine ? ' is-on' : ''}`} aria-pressed={r.mine} aria-label={`${r.emoji} ${r.count}`} onClick={() => actions.react.mutate({ id: m.id, emoji: r.emoji, on: !r.mine })}>{r.emoji} {r.count}</button>)}</span>}
      {!readOnly && !m.deleted && (
        <div className="msg-actions">
          <button type="button" className="btn btn-small" aria-haspopup="true" aria-expanded={menu} aria-label={t('chat.messageActions')} onClick={() => setMenu(!menu)} data-testid="msg-more"><Icon name="erp.action.more" size={16} /></button>
          {menu && (
            <div className="msg-menu" role="menu">
              <div role="group" aria-label={t('chat.react')}>{EMOJI.map((e) => <button key={e} type="button" role="menuitem" className="btn btn-small" onClick={() => { actions.react.mutate({ id: m.id, emoji: e, on: !m.reactions.find((r) => r.emoji === e)?.mine }); setMenu(false); }}>{e}</button>)}</div>
              <button type="button" role="menuitem" className="btn btn-small" onClick={() => { onReply(m); setMenu(false); }}>{t('chat.reply')}</button>
              {m.canEdit && <button type="button" role="menuitem" className="btn btn-small" onClick={() => { setEdit(m.body); setMenu(false); }}>{t('chat.edit')}</button>}
              <button type="button" role="menuitem" className="btn btn-small" data-testid="msg-star" onClick={() => run(() => fx.star.mutateAsync({ id: m.id, on: !m.starred }))}>{m.starred ? t('chat.removeTheStar') : t('chat.star')}</button>
              <button type="button" role="menuitem" className="btn btn-small" data-testid="msg-pin" onClick={() => run(() => fx.pin.mutateAsync({ id: m.id, on: !m.pinned }))}>{m.pinned ? t('chat.unpin') : t('chat.pinToTheConversation')}</button>
              {m.mine && <button type="button" role="menuitem" className="btn btn-small" onClick={() => setWho(!who)}>{t('chat.whoHasReadIt')}</button>}
              {m.mine && !m.instruction && m.kind !== 'VOICE' && can(session, 'msg.instruction.send') && <button type="button" role="menuitem" className="btn btn-small" data-testid="msg-instruction" onClick={() => { setPanel('instruction'); setMenu(false); }}>{t('chat.makeThisAnInstruction')}</button>}
              <button type="button" role="menuitem" className="btn btn-small" data-testid="msg-to-action" onClick={() => { setPanel('action'); setMenu(false); }}>{t('chat.makeATaskOr')}</button>
              <button type="button" role="menuitem" className="btn btn-small" data-testid="msg-hide" onClick={() => run(() => fx.hide.mutateAsync(m.id))}>{t('chat.deleteForMe')}</button>
              {forwardTargets.length > 0 && <label className="msg-forward"><span className="sr-only">{t('chat.forwardTo')}</span><select defaultValue="" onChange={(e) => { if (e.target.value) run(() => actions.forward.mutateAsync({ id: m.id, conversationIds: [Number(e.target.value)] })); }}><option value="">{t('chat.forwardTo2')}</option>{forwardTargets.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}</select></label>}
              {m.canDelete && <button type="button" role="menuitem" className="btn btn-small" data-testid="msg-delete" onClick={() => { const reason = m.mine ? undefined : window.prompt('Why are you deleting this message?') ?? ''; if (m.mine || reason) run(() => actions.remove.mutateAsync({ id: m.id, reason })); }}>{t('chat.deleteForEveryone')}</button>}
            </div>
          )}
        </div>
      )}
      {panel === 'instruction' && <InstructionForm m={m} onClose={() => setPanel(null)} />}
      {panel === 'action' && <ActionPanel m={m} onClose={() => setPanel(null)} />}
      {error && <p className="field-error" role="alert">{errorText(error)}</p>}
    </li>
  );
}

// ---- the composer ----
function Composer({ id, session, actions, replyTo, setReplyTo, members, compact, outbox = null }) {
  const tt = useT('plat');
  const qc = useQueryClient();
  const user = session?.user ?? 'me';
  const [text, setText] = useState(() => lsGet(draftKey(user, id)));
  const [files, setFiles] = useState([]);
  const [links, setLinks] = useState([]);
  const [picker, setPicker] = useState(false);
  const [emoji, setEmoji] = useState(false);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [recording, setRecording] = useState(null);
  const input = useRef(null);
  useEffect(() => { setText(lsGet(draftKey(user, id))); setFiles([]); setLinks([]); setReplyTo(null); }, [id, user, setReplyTo]);
  const lastTyping = useRef(0);
  const change = (v) => { setText(v); lsSet(draftKey(user, id), v); if (v && Date.now() - lastTyping.current > 3000) { lastTyping.current = Date.now(); sendTyping(id); } };
  const [voice, setVoice] = useState(null);
  const mention = /(?:^|\s)@([A-Za-z0-9._-]*)$/.exec(text);
  const suggestions = mention ? members.filter((m) => m.username !== user && (m.username.toLowerCase().startsWith(mention[1].toLowerCase()) || m.name.toLowerCase().includes(mention[1].toLowerCase()))).slice(0, 5) : [];
  const v42 = useFlagOn('ff.msg.pack42'); // PACK-42: photographs made smaller before upload, the progress of each upload, voice notes in Opus with a time limit
  const [progress, setProgress] = useState(null); // { name, pct }
  const maxVoiceSeconds = 300; // the default of Messaging Settings; the server checks the company's own value and refuses a longer note
  const attach = async (list) => {
    setBusy(true); setError(null);
    try {
      for (const raw of list) {
        const f = v42 ? await compressImage(raw) : raw;
        if (v42) setProgress({ name: f.name, pct: 0 });
        const done = await uploadToConversation(f, id, v42 ? (fraction) => setProgress({ name: f.name, pct: Math.round(Math.min(1, Math.max(0, Number(fraction) || 0)) * 100) }) : undefined);
        setFiles((cur) => [...cur, { id: done.id, name: f.name, kind: f.type?.startsWith('audio') ? 'VOICE' : 'FILE', compressed: f !== raw }]);
      }
    } catch (e) { setError(e); } finally { setBusy(false); setProgress(null); }
  };
  const record = async () => {
    if (recording) { recording.stop(); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = v42 ? voiceMime() : '';
      const rec = mime ? new MediaRecorder(stream, { mimeType: mime, audioBitsPerSecond: 32_000 }) : new MediaRecorder(stream);
      const limit = v42 ? setTimeout(() => { if (rec.state === 'recording') rec.stop(); }, (maxVoiceSeconds ?? 300) * 1000) : null;
      const chunks = [];
      const peaks = [];
      const started = Date.now();
      let meter = null;
      try { // the loudness every tenth of a second becomes the waveform of the note
        const ctx = new (globalThis.AudioContext ?? globalThis.webkitAudioContext)();
        const an = ctx.createAnalyser(); an.fftSize = 512;
        ctx.createMediaStreamSource(stream).connect(an);
        const buf = new Uint8Array(an.fftSize);
        meter = setInterval(() => { an.getByteTimeDomainData(buf); let max = 0; for (const v of buf) max = Math.max(max, Math.abs(v - 128)); peaks.push(Math.min(100, Math.round((max / 128) * 140))); }, 100);
        rec.addEventListener('stop', () => { clearInterval(meter); ctx.close().catch(() => {}); });
      } catch { /* a note without a waveform is still a note */ }
      rec.ondataavailable = (e) => chunks.push(e.data);
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop()); setRecording(null); if (limit) clearTimeout(limit);
        const step = Math.max(1, Math.ceil(peaks.length / 40));
        const wave = []; for (let i = 0; i < peaks.length; i += step) wave.push(Math.max(...peaks.slice(i, i + step)));
        setVoice({ durationMs: Date.now() - started, waveform: wave.length ? wave : [20, 40, 60, 40, 20] });
        const type = v42 && mime ? mime.split(';')[0] : 'audio/webm';
        await attach([new File(chunks, `voice-${Date.now()}.${voiceExtension(type)}`, { type })]);
      };
      rec.start(); setRecording(rec);
    } catch { setError(new Error('The microphone could not be used.')); }
  };
  const send = async (e) => {
    e?.preventDefault();
    if (!text.trim() && !files.length && !links.length) return;
    setError(null);
    try {
      const isVoice = files.length === 1 && files[0].kind === 'VOICE' && !text.trim();
      const voiceMeta = voice;
      const body = { body: text.trim(), attachments: files.map((f) => f.id), recordLinks: links.map((l) => ({ entity: l.entity, id: l.id })), replyToId: replyTo?.id, kind: isVoice ? 'VOICE' : 'TEXT', voice: isVoice && voiceMeta ? voiceMeta : undefined };
      // PACK-40: through the outbox, which keeps the message and its client id until the server has it
      if (outbox) { const sent = outbox.enqueue(id, body); change(''); setFiles([]); setLinks([]); setReplyTo(null); setVoice(null); await sent; qc.invalidateQueries({ queryKey: ['msg'] }); return; }
      await actions.send.mutateAsync({ ...body, clientId: globalThis.crypto.randomUUID().replace(/-/g, '') });
      change(''); setFiles([]); setLinks([]); setReplyTo(null); setVoice(null);
    } catch (er) { setError(er); }
  };
  return (
    <form className={`msg-composer${compact ? ' is-compact' : ''}`} onSubmit={send} noValidate aria-label={tt('chat.writeAMessage')} data-testid="composer">
      {replyTo && <p className="msg-replying muted small">{tt('chat.replyingTo')}{' '}<strong>{replyTo.sender.name}</strong>: {replyTo.body.slice(0, 60)} <button type="button" className="btn btn-small" onClick={() => setReplyTo(null)}>{tt('chat.cancel')}</button></p>}
      {(files.length > 0 || links.length > 0) && <ul className="msg-pending" aria-label={tt('chat.attached')}>{files.map((f) => <li key={f.id}>{f.name} <button type="button" className="btn btn-small" aria-label={`Remove ${f.name}`} onClick={() => setFiles(files.filter((x) => x.id !== f.id))}>×</button></li>)}{links.map((l) => <li key={`${l.entity}${l.id}`}>{l.label} <button type="button" className="btn btn-small" aria-label={`Remove ${l.label}`} onClick={() => setLinks(links.filter((x) => x !== l))}>×</button></li>)}</ul>}
      {suggestions.length > 0 && <ul className="msg-suggest" role="listbox" aria-label={tt('chat.peopleToMention')}>{suggestions.map((m) => <li key={m.username}><button type="button" role="option" aria-selected="false" onClick={() => change(text.replace(/@[A-Za-z0-9._-]*$/, `@${m.username} `))}>{m.name} <span className="muted small">@{m.username}</span></button></li>)}</ul>}
      <div className="msg-compose-row">
        <label className="sr-only" htmlFor={`compose-${id}`}>{tt('chat.message')}</label>
        <textarea id={`compose-${id}`} rows="1" value={text} maxLength={4000} placeholder={tt('chat.writeAMessageTo')} onChange={(e) => change(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }} data-testid="compose-input" />
        <button type="button" className="btn" aria-label={tt('chat.attachAFileOr')} onClick={() => input.current?.click()} disabled={busy}><Icon name="erp.action.attach" size={18} /></button>
        <input ref={input} type="file" hidden multiple data-testid="compose-file" onChange={(e) => { attach([...e.target.files]); e.target.value = ''; }} />
        <button type="button" className="btn" aria-label={tt('chat.linkARecord')} onClick={() => setPicker(!picker)} aria-expanded={picker} data-testid="compose-record"><Icon name="erp.action.drill" size={18} /></button>
        <button type="button" className="btn" aria-label={tt('chat.emoji')} onClick={() => setEmoji(!emoji)} aria-expanded={emoji}>😊</button>
        {typeof MediaRecorder !== 'undefined' && <button type="button" className={`btn${recording ? ' btn-primary' : ''}`} aria-label={recording ? tt('chat.stopRecording') : tt('chat.recordAVoiceNote')} aria-pressed={Boolean(recording)} onClick={record}><Icon name="erp.action.notify" size={18} /></button>}
        <button type="submit" className="btn btn-primary" disabled={actions.send.isPending || busy} data-testid="compose-send"><Icon name="erp.action.submit" size={18} />{' '}{tt('chat.send')}</button>
      </div>
      {emoji && <div className="msg-emoji" role="group" aria-label={tt('chat.emoji')}>{[...EMOJI, '👏', '🙂', '😅', '👀', '🚧', '🏗️'].map((e) => <button key={e} type="button" className="btn btn-small" onClick={() => { change(text + e); setEmoji(false); }}>{e}</button>)}</div>}
      {picker && <RecordPicker onPick={(l) => { setLinks((cur) => (cur.some((x) => x.entity === l.entity && x.id === l.id) ? cur : [...cur, l])); setPicker(false); }} />}
      {progress && <p className="msg-upload muted small" role="status" data-testid="upload-progress"><span>{tt('upload.progress', { name: progress.name, pct: progress.pct })}</span> <progress max="100" value={progress.pct} aria-label={tt('upload.progressLabel')} /></p>}
      {error && <p className="field-error" role="alert" data-testid="compose-error">{errorText(error)}</p>}
    </form>
  );
}
export function RecordPicker({ onPick }) {
  const tt = useT('plat');
  const [types, setTypes] = useState(null);
  const [type, setType] = useState('');
  const [q, setQ] = useState('');
  const [rows, setRows] = useState([]);
  useEffect(() => { api.get('/msg/record-types').then((r) => { setTypes(r.data.rows); setType(r.data.rows[0]?.type ?? ''); }).catch(() => setTypes([])); }, []);
  useEffect(() => { if (!type) return undefined; let live = true; api.get(`/msg/records?type=${type}&q=${encodeURIComponent(q)}`).then((r) => live && setRows(r.data.rows)).catch(() => live && setRows([])); return () => { live = false; }; }, [type, q]);
  if (types && types.length === 0) return <p className="muted small">{tt('chat.thereAreNoKinds')}</p>;
  return (
    <div className="msg-picker" role="group" aria-label={tt('chat.linkARecord')}>
      <label className="field"><span>{tt('chat.kindOfRecord')}</span><select value={type} onChange={(e) => setType(e.target.value)}>{(types ?? []).map((t) => <option key={t.type} value={t.type}>{t.label}</option>)}</select></label>
      <label className="field"><span>{tt('chat.numberOrTitle')}</span><input type="search" value={q} onChange={(e) => setQ(e.target.value)} data-testid="picker-q" /></label>
      <ul aria-label={tt('chat.records')}>{rows.map((r) => <li key={r.id}><button type="button" className="btn btn-small" onClick={() => onPick({ entity: r.entity, id: r.id, label: r.label })} data-testid="picker-row">{r.label}{r.status ? ` · ${r.status}` : ''}</button></li>)}{rows.length === 0 && <li className="muted small">{tt('chat.nothingFound')}</li>}</ul>
    </div>
  );
}

// ---- a conversation ----
/** PACK-43 (ff.msg.pack43): the state of the connection over the conversation: offline (what is written waits in the outbox and in the draft), reconnecting, and back online. */
export function useConnection() {
  const read = () => (typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : connectionState() === 'offline' ? 'reconnecting' : 'online');
  const [state, setState] = useState(read);
  const [back, setBack] = useState(false);
  useEffect(() => {
    let last = read();
    const update = () => { const now = read(); if (now === 'online' && last !== 'online') { setBack(true); setTimeout(() => setBack(false), 4000); } last = now; setState(now); };
    const off = onConnectionState(update);
    window.addEventListener('online', update); window.addEventListener('offline', update);
    return () => { off(); window.removeEventListener('online', update); window.removeEventListener('offline', update); };
  }, []);
  return { state, back };
}
function ConnectionBanner({ waiting }) {
  const t = useT('plat');
  const { state, back } = useConnection();
  if (state === 'online' && !back) return null;
  return (
    <p className={`notice small msg-connection is-${back ? 'back' : state}`} role="status" aria-live="polite" data-testid="msg-connection" data-state={back ? 'back' : state}>
      {state === 'offline' ? t('connection.offline', { count: waiting }) : state === 'reconnecting' ? t('connection.reconnecting') : t('connection.back')}
    </p>
  );
}

/** PACK-40: messages still in the outbox, under the thread: sending, waiting for the network (sent by itself when it returns), or refused by the server (with why). */
function Outgoing({ items, box }) {
  const t = useT('plat');
  return (
    <ul className="msg-outgoing" aria-label={t('outbox.title')} data-testid="msg-outgoing">
      {items.map((i) => (
        <li key={i.clientId} className={`msg-bubble is-mine is-pending is-${i.state.toLowerCase()}`} data-testid="msg-pending" data-state={i.state}>
          {i.body.body && <p className="msg-text">{i.body.body}</p>}
          <span className="msg-meta muted small" role="status">{i.state === 'SENDING' ? t('outbox.sending') : i.state === 'WAITING' ? t('outbox.waiting') : t('outbox.refused', { why: i.error ?? '' })}</span>
          {i.state !== 'SENDING' && <span className="actions"><button type="button" className="btn btn-small" onClick={() => box.retry(i.clientId)} data-testid="msg-retry">{t('outbox.retry')}</button><button type="button" className="btn btn-small" onClick={() => box.discard(i.clientId)}>{t('outbox.discard')}</button></span>}
        </li>
      ))}
    </ul>
  );
}

export function ConversationView({ id, session, around, compact = false, onBack, onDetails, onPopOut, onClose, onMinimise }) {
  const t = useT('plat');
  const conv = useConversation(id);
  const msgs = useMessages(id, around);
  const actions = useMessageActions(id);
  const fx = useFeatureActions(id);
  const typing = useTyping(id, session?.user);
  const v39 = useFlagOn('ff.msg.pack39');
  const v40 = useFlagOn('ff.msg.pack40');
  const v43 = useFlagOn('ff.msg.pack43'); // PACK-43: a banner while the connection is lost, and when it returns // PACK-40: messages go through the outbox and wait there, with their client id, until the server has them
  const outbox = useOutbox(session?.user, id, v40); // PACK-39: grouped bubbles, a "new messages" line, older pages and a drawn window for long conversations
  const [jump, setJump] = useState(around ?? null);
  const [replyTo, setReplyTo] = useState(null);
  const [flag, setFlag] = useState(false);
  const bottom = useRef(null);
  const list = useConversations({ view: 'all', limit: 30 });
  useLiveRefresh(id ? [`conv:${id}`] : [], [['msg']]);
  const rows = msgs.data?.rows ?? [];
  const lastId = rows.length ? rows[rows.length - 1].id : 0;
  useEffect(() => { if (v39 && !jump) return; if (jump && document.getElementById(`msg-${jump}`)) document.getElementById(`msg-${jump}`).scrollIntoView?.({ block: 'center' }); else bottom.current?.scrollIntoView?.({ block: 'end' }); }, [lastId, id, jump, msgs.data]);
  useEffect(() => { setJump(around ?? null); }, [around, id]);
  useEffect(() => { if (msgs.data && lastId > 0 && !msgs.data.readOnly) markDelivered(id, lastId); }, [lastId, id]); // the sender is told that this screen has the messages
  useEffect(() => { if (msgs.data && lastId > (msgs.data.lastRead ?? 0) && !actions.read.isPending) actions.read.mutate(); }, [lastId, msgs.data?.lastRead]);
  const forwardTargets = (list.data?.rows ?? []).filter((c) => c.id !== id && !c.readOnly && !c.archived).slice(0, 12);
  const c = conv.data;
  const memberList = c?.members ?? [];
  const others = c?.type === 'DIRECT' || (c?.members?.length ?? 0) <= 12 ? memberList.filter((m) => m.username !== session?.user).map((m) => m.username) : [];
  const calls = useCalls(c && c.type !== 'EXTERNAL' ? id : null);
  const startCall = async (type) => { try { const r = await fx.startCall.mutateAsync(type); window.history.pushState(null, '', `/collab/call?call=${r.call.id}`); window.dispatchEvent(new PopStateEvent('popstate')); } catch (e) { window.alert(errorText(e)); } };
  let lastDay = '';
  if (c?.secure) return <SecureConversation id={id} c={c} session={session} compact={compact} onBack={onBack} onDetails={onDetails} onPopOut={onPopOut} onClose={onClose} onMinimise={onMinimise} />;
  return (
    <section className={`msg-conv${compact ? ' is-compact' : ''}${v39 ? ' is-v39' : ''}`} aria-label={c ? `Conversation with ${c.title}` : t('chat.conversation')} data-testid="msg-conversation">
      <header className="msg-conv-head">
        {onBack && <button type="button" className="btn" onClick={onBack} aria-label={t('chat.backToTheConversations')} data-testid="msg-back"><Icon name="erp.action.previous" size={18} /></button>}
        <div className="msg-conv-title"><h2>{c?.title ?? t('chat.conversation')}</h2><span className="muted small">{c ? `${t(`chat.type.${c.type}`)}${c.type !== 'EXTERNAL' && c.members ? ` · ${t('chat.memberCount', { count: c.members.length })}` : ''}${c.archived ? ` · ${t('chat.archivedMark')}` : ''}` : ''}</span>{others.length > 0 && <PresenceLine users={others} />}</div>
        {c && c.type !== 'EXTERNAL' && !compact && <><button type="button" className="btn" onClick={() => startCall('AUDIO')} aria-label={t('chat.startAVoiceCall')} disabled={fx.startCall.isPending} data-testid="call-audio">📞</button><button type="button" className="btn" onClick={() => startCall('VIDEO')} aria-label={t('chat.startAVideoCall')} disabled={fx.startCall.isPending} data-testid="call-video">🎥</button></>}
        {c && c.type !== 'EXTERNAL' && !compact && <button type="button" className="btn" onClick={() => setFlag(!flag)} aria-expanded={flag} data-testid="msg-flag">{t('chat.flag')}</button>}
        {onDetails && <button type="button" className="btn" onClick={onDetails} aria-label={t('chat.conversationDetails')} data-testid="msg-details"><Icon name="erp.action.info" size={18} /></button>}
        {onPopOut && <button type="button" className="btn" onClick={onPopOut} aria-label={t('chat.openInASmall')} data-testid="msg-popout"><Icon name="erp.action.next" size={18} /></button>}
        {onMinimise && <button type="button" className="btn" onClick={onMinimise} aria-label={t('chat.minimise')}>–</button>}
        {onClose && <button type="button" className="btn" onClick={onClose} aria-label={t('chat.closeThisWindow')}>×</button>}
      </header>
      {flag && <EscalatePanel convId={id} onClose={() => setFlag(false)} />}
      {calls.data?.active && <p className="notice msg-call-banner" role="status" data-testid="call-banner">{t('chat.aCallIsGoing')}{' '}<a href={`/collab/call?call=${calls.data.active}`} onClick={(e) => { e.preventDefault(); window.history.pushState(null, '', `/collab/call?call=${calls.data.active}`); window.dispatchEvent(new PopStateEvent('popstate')); }}>{t('chat.joinTheCall')}</a></p>}
      {c && c.type !== 'EXTERNAL' && <PinsBar id={id} onJump={(mid) => { setJump(mid); document.getElementById(`msg-${mid}`)?.scrollIntoView?.({ block: 'center' }); }} />}
      {(conv.isError || msgs.isError) && <QueryError error={conv.error ?? msgs.error} what="this conversation" permission="" onRetry={() => { conv.refetch(); msgs.refetch(); }} />}
      {msgs.isPending && !msgs.isError && <Skeleton label={t('chat.loadingMessages')} rows={3} />}
      {msgs.data && v39 && !around && (
        <Thread convId={id} latest={rows} hasMore={msgs.data.hasMore} lastRead={msgs.data.lastRead} emptyText={t('chat.noMessagesYetSay')}
          renderMessage={(m, grouped) => <Bubble key={m.id} m={m} grouped={grouped} actions={actions} fx={fx} highlight={jump === m.id} onReply={setReplyTo} readOnly={msgs.data.readOnly || c?.archived} forwardTargets={forwardTargets} session={session} />} />
      )}
      {msgs.data && !(v39 && !around) && (
        <ol className="msg-thread" aria-label={t('chat.messages')} tabIndex={0} data-testid="msg-thread">
          {rows.length === 0 && <li className="muted msg-empty">{t('chat.noMessagesYetSay')}</li>}
          {rows.map((m) => {
            const day = dayKey(m.createdAt);
            const sep = day !== lastDay;
            lastDay = day;
            return (
              <Fragment key={m.id}>
                {sep && <li className="msg-day" role="separator" aria-label={formatDate(m.createdAt)}><span>{day === dayKey(new Date().toISOString()) ? t('chat.today') : formatDate(m.createdAt)}</span></li>}
                <Bubble m={m} actions={actions} fx={fx} highlight={jump === m.id} onReply={setReplyTo} readOnly={msgs.data.readOnly || c?.archived} forwardTargets={forwardTargets} session={session} />
              </Fragment>
            );
          })}
          <li ref={bottom} aria-hidden="true" />
        </ol>
      )}
      {v43 && <ConnectionBanner waiting={outbox.items.length} />}
      {outbox.items.length > 0 && <Outgoing items={outbox.items} box={outbox.box} />}
      <TypingLine names={typing} />
      {msgs.data && !msgs.data.readOnly && !c?.archived && <Composer id={id} session={session} actions={actions} replyTo={replyTo} setReplyTo={setReplyTo} members={memberList} compact={compact} outbox={outbox.box} />}
      {msgs.data?.readOnly && <p className="muted small msg-readonly" data-testid="msg-readonly">{t('chat.thisIsAThread')}</p>}
      {c?.archived && <p className="muted small msg-readonly">{t('chat.thisConversationIsArchived')}</p>}
    </section>
  );
}

function CallHistory({ id }) {
  const t = useT('plat');
  const q = useCalls(id);
  const rows = q.data?.rows ?? [];
  return (
    <section aria-labelledby="md-calls"><h3 id="md-calls">{t('chat.calls')}</h3>
      {rows.length === 0 ? <p className="muted small">{t('chat.noCallsYet')}</p> : <ul aria-label={t('chat.calls')} data-testid="call-history">{rows.map((r) => <li key={r.id}>{r.type === 'VIDEO' ? t('chat.video') : t('chat.voice')}{' '}{t('chat.callBy', { name: r.startedBy.name ?? '' })}, {r.status.toLowerCase()}{r.durationSeconds != null ? `, ${Math.floor(r.durationSeconds / 60)} min ${r.durationSeconds % 60} s` : ''} <span className="muted small">{formatDateTime(r.startedAt)}</span></li>)}</ul>}
    </section>
  );
}

// ---- details ----
const MUTES = [['', 'Not muted'], ['1h', 'Mute for 1 hour'], ['8h', 'Mute for 8 hours'], ['1w', 'Mute for 1 week'], ['forever', 'Mute until I unmute']];
export function Details({ id, session, onClose, onLeft }) {
  const tt = useT('plat');
  const conv = useConversation(id);
  const actions = useMessageActions(id);
  const [who, setWho] = useState('');
  const [error, setError] = useState(null);
  const people = usePeople(who);
  const run = async (fn) => { setError(null); try { return await fn(); } catch (e) { setError(e); return null; } };
  const c = conv.data;
  if (conv.isPending) return <Skeleton label={tt('chat.loadingTheDetails')} />;
  if (conv.isError) return <QueryError error={conv.error} what="the details" permission="" onRetry={conv.refetch} />;
  const muteValue = c.mine.muted ? 'forever' : '';
  const setMute = (v) => actions.settings.mutate({ mutedUntil: v === '' ? null : new Date(Date.now() + ({ '1h': 3_600_000, '8h': 8 * 3_600_000, '1w': 7 * 86_400_000, forever: 3650 * 86_400_000 })[v]).toISOString() });
  return (
    <aside className="msg-details" aria-label={tt('chat.conversationDetails')} data-testid="msg-details-panel">
      <header className="msg-conv-head"><h2>{tt('chat.details')}</h2>{onClose && <button type="button" className="btn" onClick={onClose} aria-label={tt('chat.closeTheDetails')}>×</button>}</header>
      {error && <p className="field-error" role="alert">{errorText(error)}</p>}
      <section aria-labelledby="md-me"><h3 id="md-me">{tt('chat.mySettings')}</h3>
        <div className="toolbar">
          <label className="field field-inline"><span>{tt('chat.pinned')}</span><input type="checkbox" checked={c.mine.pinned} onChange={(e) => actions.settings.mutate({ pinned: e.target.checked })} data-testid="set-pin" /></label>
          <label className="field field-inline"><span>{tt('chat.mentionsOnly')}</span><input type="checkbox" checked={c.mine.mentionOnly} onChange={(e) => actions.settings.mutate({ mentionOnly: e.target.checked })} data-testid="set-mentions" /></label>
          <label className="field field-inline"><span>{tt('chat.notifications')}</span><select value={muteValue} onChange={(e) => setMute(e.target.value)} data-testid="set-mute">{MUTES.map(([k]) => <option key={k} value={k}>{tt(`chat.mute.${k || 'none'}`)}</option>)}</select></label>
          <label className="field field-inline"><span>{tt('chat.archivedForMe')}</span><input type="checkbox" checked={c.mine.archived} onChange={(e) => actions.settings.mutate({ archived: e.target.checked })} /></label>
        </div>
      </section>
      {c.canManage && (
        <section aria-labelledby="md-admin"><h3 id="md-admin">{tt('chat.administration')}</h3>
          <form onSubmit={(e) => { e.preventDefault(); const t = new FormData(e.currentTarget).get('title'); run(() => actions.rename.mutateAsync(String(t))); }}><label className="field"><span>{tt('chat.name')}</span><input name="title" defaultValue={c.title} maxLength={120} /></label><button className="btn btn-small" type="submit">{tt('chat.rename')}</button></form>
          <button type="button" className="btn btn-small" onClick={() => run(() => actions.archive.mutateAsync(!c.archived))}>{c.archived ? tt('chat.unarchiveForEveryone') : tt('chat.archiveForEveryone')}</button>
        </section>
      )}
      {c.type !== 'EXTERNAL' && (
        <section aria-labelledby="md-members"><h3 id="md-members">{tt('chat.members', { membersCount: c.members.length ?? '' })})</h3>
          {c.autoMembership && <p className="muted small">{tt('chat.membersOfThisChannel')}</p>}
          <ul className="msg-members" aria-label={tt('chat.members2')}>
            {c.members.map((m) => (
              <li key={m.username} data-testid="member"><span>{m.name}{m.username === session?.user ? " " + tt('chat.you') : ''}</span> <span className="muted small">{m.role === 'ADMIN' ? tt('chat.administrator') : ''}{m.source === 'AUTO' ? " " + tt('chat.byAssignment') : ''}</span>
                {c.canManage && m.username !== session?.user && <button type="button" className="btn btn-small" onClick={() => run(() => actions.role.mutateAsync({ user: m.username, role: m.role === 'ADMIN' ? 'MEMBER' : 'ADMIN' }))}>{m.role === 'ADMIN' ? tt('chat.makeMember') : tt('chat.makeAdministrator')}</button>}
                {c.canManage && m.username !== session?.user && m.source !== 'AUTO' && <button type="button" className="btn btn-small" aria-label={`Remove ${m.name}`} onClick={() => run(() => actions.removeMember.mutateAsync(m.username))}>{tt('chat.remove')}</button>}
              </li>
            ))}
          </ul>
          {c.canManage && c.type !== 'DIRECT' && (
            <div className="msg-add"><label className="field"><span>{tt('chat.addSomeone')}</span><input type="search" value={who} onChange={(e) => setWho(e.target.value)} data-testid="add-member-q" /></label>
              {who && <ul aria-label={tt('chat.people')}>{(people.data ?? []).filter((p) => !c.members.some((m) => m.username === p.username)).map((p) => <li key={p.username}><button type="button" className="btn btn-small" onClick={async () => { const r = await run(() => actions.addMembers.mutateAsync([p.username])); if (r) setWho(''); }}>{p.name} <span className="muted small">@{p.username}</span></button></li>)}</ul>}</div>
          )}
          {!['DIRECT'].includes(c.type) && !(c.autoMembership) && <button type="button" className="btn btn-small" onClick={async () => { if (window.confirm('Leave this conversation?')) { const r = await run(() => actions.removeMember.mutateAsync(session?.user)); if (r) onLeft?.(); } }} data-testid="leave">{tt('chat.leaveTheConversation')}</button>}
        </section>
      )}
      {c.type !== 'EXTERNAL' && <Gallery id={id} />}
      {c.type !== 'EXTERNAL' && <CallHistory id={id} />}
      <section aria-labelledby="md-files"><h3 id="md-files">{tt('chat.sharedFiles')}</h3>
        {c.files.length === 0 ? <p className="muted small">{tt('chat.noFilesSharedYet')}</p> : <ul aria-label={tt('chat.files')}>{c.files.map((f) => <li key={f.id}><FileChip f={f} /></li>)}</ul>}
      </section>
      <section aria-labelledby="md-links"><h3 id="md-links">{tt('chat.linkedRecords')}</h3>
        {c.links.length === 0 ? <p className="muted small">{tt('chat.noRecordsLinkedYet')}</p> : <ul aria-label={tt('chat.records')}>{c.links.map((l, i) => <li key={i}><Card l={l} /></li>)}</ul>}
        {c.type === 'RECORD' && <p className="muted small">{tt('chat.thisConversationBelongsTo', { createdAt: formatDateTime(c.createdAt) })}</p>}
      </section>
    </aside>
  );
}

// ---- the small windows (FR-07): a shared store, so the page and the dock agree on which chats are open over any page ----
const WKEY = 'erp.msg.windows';
const wRead = () => { try { return JSON.parse(sessionStorage.getItem(WKEY) ?? '[]'); } catch { return []; } };
let windows = wRead();
const wListeners = new Set();
const wSet = (next) => { windows = next; try { sessionStorage.setItem(WKEY, JSON.stringify(next)); } catch { /* kept for this page view */ } wListeners.forEach((l) => l()); };
export const chatWindows = {
  list: () => windows,
  open: (id) => wSet(windows.some((w) => w.id === id) ? windows.map((w) => (w.id === id ? { ...w, min: false } : w)) : [...windows.slice(-2), { id, min: false }]),
  close: (id) => wSet(windows.filter((w) => w.id !== id)),
  toggle: (id) => wSet(windows.map((w) => (w.id === id ? { ...w, min: !w.min } : w))),
  subscribe: (fn) => { wListeners.add(fn); return () => wListeners.delete(fn); },
};
export const useChatWindows = () => useSyncExternalStore(chatWindows.subscribe, chatWindows.list);
