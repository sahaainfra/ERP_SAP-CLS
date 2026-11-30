import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api/index.js';
import { formatDate } from '../format.js';
import { useT } from '../i18n/index.js';

// PACK-39 (ff.msg.pack39): the thread of a conversation for long histories. The newest page comes from the conversation's query as before; older pages are fetched with the `before` cursor
// when the reader scrolls to the top, and only a window of the loaded messages is drawn (the rest stays in memory), so a conversation of 5,000 messages scrolls like one of 50.
// Messages of one sender within five minutes are grouped (the name is shown once), a "new messages" line marks where the reader stopped, and a button brings them back to the newest
// message when they have scrolled up. Nothing here decides who may see what: every page comes from the permission-checked API.
import { GROUP_MS, PAGE, WINDOW, dayKey, groupStarts, mergePages, unreadStart } from './thread-model.js';

export { GROUP_MS };

export default function Thread({ convId, latest, hasMore, lastRead, renderMessage, emptyText }) {
  const t = useT('plat');
  const [older, setOlder] = useState([]);
  const [olderMore, setOlderMore] = useState(true);
  const [shown, setShown] = useState(WINDOW);
  const [loading, setLoading] = useState(false);
  const [atBottom, setAtBottom] = useState(true);
  const [failed, setFailed] = useState(false);
  const box = useRef(null);
  const anchor = useRef(null); // the scroll height before older messages were added on top
  const firstRead = useRef({ conv: null, lastRead: 0 }); // where the reader stopped when the conversation was opened
  if (firstRead.current.conv !== convId) firstRead.current = { conv: convId, lastRead: lastRead ?? 0 };
  useEffect(() => { setOlder([]); setOlderMore(true); setShown(WINDOW); setAtBottom(true); }, [convId]);

  const rows = useMemo(() => mergePages(older, latest), [older, latest]);
  const start = Math.max(0, rows.length - shown);
  const visible = rows.slice(start);
  const starts = useMemo(() => groupStarts(visible), [visible]);
  const unread = useMemo(() => unreadStart(rows, firstRead.current.lastRead), [rows]);
  const canOlder = start > 0 || (hasMore && olderMore);

  const loadOlder = useCallback(async () => {
    if (loading) return;
    anchor.current = box.current ? box.current.scrollHeight - box.current.scrollTop : null;
    if (start > 0) { setShown((s) => s + PAGE); return; }
    if (!(hasMore && olderMore) || !rows.length) return;
    setLoading(true); setFailed(false);
    try {
      const page = (await api.get(`/msg/conversations/${convId}/messages?limit=${PAGE}&before=${rows[0].id}`)).data;
      setOlder((o) => mergePages(page.rows, o));
      setOlderMore(Boolean(page.hasMore));
      setShown((s) => s + page.rows.length);
    } catch { setFailed(true); } finally { setLoading(false); }
  }, [loading, start, hasMore, olderMore, rows, convId]);

  // keep the reader's place when older messages are drawn above them
  useLayoutEffect(() => {
    if (anchor.current != null && box.current) { box.current.scrollTop = box.current.scrollHeight - anchor.current; anchor.current = null; }
  }, [shown, older]);
  // follow the newest message while the reader is at the bottom
  const lastId = rows.length ? rows[rows.length - 1].id : 0;
  useEffect(() => { if (atBottom && box.current) pinBottom(); }, [lastId, convId]);
  // on opening, show the "new messages" line rather than the very bottom
  useEffect(() => { if (unread.id) document.getElementById(`msg-${unread.id}`)?.scrollIntoView?.({ block: 'start' }); }, [convId, unread.id === null]);

  const onScroll = () => {
    const el = box.current;
    if (!el) return;
    setAtBottom(el.scrollHeight - el.scrollTop - el.clientHeight < 80);
    if (el.scrollTop < 120 && canOlder) loadOlder();
  };
  // Bubbles off screen are not laid out (content-visibility), so the height of the thread settles over a few frames once they are drawn: keep the newest message pinned
  // until it has; on a phone the page itself may be what scrolls, so the newest message is brought into view as well.
  const pinBottom = () => {
    let frames = 0;
    const step = () => { const el = box.current; if (!el) return; el.scrollTop = el.scrollHeight; el.lastElementChild?.scrollIntoView?.({ block: 'end' }); frames += 1; if (frames < 20) requestAnimationFrame(step); };
    step();
  };
  const toBottom = () => { pinBottom(); setAtBottom(true); };

  let lastDay = start > 0 ? dayKey(rows[start - 1].createdAt) : '';
  return (
    <div className="msg-thread-wrap">
      <ol className="msg-thread is-v39" aria-label={t('thread.messages')} tabIndex={0} data-testid="msg-thread" ref={box} onScroll={onScroll} aria-busy={loading}>
        {canOlder && <li className="msg-older"><button type="button" className="btn btn-small" onClick={loadOlder} disabled={loading} data-testid="msg-older">{loading ? t('thread.loadingOlder') : t('thread.showOlder')}</button>{failed && <span className="field-error" role="alert">{t('thread.olderFailed')}</span>}</li>}
        {rows.length === 0 && <li className="muted msg-empty">{emptyText}</li>}
        {visible.map((m) => {
          const day = dayKey(m.createdAt);
          const sep = day !== lastDay;
          lastDay = day;
          return (
            <Fragment key={m.id}>
              {sep && <li className="msg-day" role="separator" aria-label={formatDate(m.createdAt)}><span>{day === dayKey(new Date().toISOString()) ? t('thread.today') : formatDate(m.createdAt)}</span></li>}
              {unread.id === m.id && <li className="msg-unread" role="separator" data-testid="msg-unread-line"><span>{t('thread.newMessages', { count: unread.count })}</span></li>}
              {renderMessage(m, !starts.has(m.id))}
            </Fragment>
          );
        })}
      </ol>
      {!atBottom && <button type="button" className="btn btn-small msg-jump" onClick={toBottom} data-testid="msg-jump">{t('thread.jumpToLatest')}</button>}
    </div>
  );
}
