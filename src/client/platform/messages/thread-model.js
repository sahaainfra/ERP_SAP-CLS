// PACK-39 (ff.msg.pack39): the rules of the long-conversation thread, without React, so they are tested on their own (tests/msg-pack39.test.js).
export const PAGE = 100;
export const WINDOW = 150;
export const GROUP_MS = 5 * 60_000;
export const dayKey = (iso) => new Date(Date.parse(iso) + 5.5 * 3_600_000).toISOString().slice(0, 10);

/** Which messages start a new group (sender change, a gap of more than five minutes, a new day, a system line). Pure, for the tests. */
export function groupStarts(rows) {
  const out = new Set();
  rows.forEach((m, i) => {
    const p = rows[i - 1];
    if (!p || m.kind === 'SYSTEM' || p.kind === 'SYSTEM' || p.sender?.username !== m.sender?.username || dayKey(p.createdAt) !== dayKey(m.createdAt) || Date.parse(m.createdAt) - Date.parse(p.createdAt) > GROUP_MS) out.add(m.id);
  });
  return out;
}
/** The first message after the reader's last read one that someone else wrote (the "new messages" line goes above it), and how many there are. */
export function unreadStart(rows, lastRead) {
  const unread = rows.filter((m) => m.id > (lastRead ?? 0) && !m.mine && m.kind !== 'SYSTEM');
  return { id: unread[0]?.id ?? null, count: unread.length };
}
/** Older pages joined to the newest one, without duplicates, in server order (the message id is the server's sequence). */
export function mergePages(older, latest) {
  const seen = new Map();
  for (const m of [...older, ...latest]) seen.set(m.id, m);
  return [...seen.values()].sort((a, b) => a.id - b.id);
}

