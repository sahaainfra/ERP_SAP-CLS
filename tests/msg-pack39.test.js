import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { GROUP_MS, groupStarts, mergePages, unreadStart } from '../src/client/platform/messages/thread-model.js';
import { CATALOGUE } from '../src/shared/i18n/locales/index.js';

// PACK-39 (ff.msg.pack39): the rules of the long-conversation thread.
const at = (min) => new Date(Date.UTC(2026, 10, 30, 4, 0) + min * 60_000).toISOString(); // 09:30 IST
const msg = (id, user, min, extra = {}) => ({ id, sender: { username: user }, createdAt: at(min), kind: 'TEXT', mine: user === 'me', ...extra });

test('PACK-39 bubbles of one sender within five minutes are grouped; a new sender, a gap, a new day or a system line starts a group', () => {
  const rows = [msg(1, 'ravi', 0), msg(2, 'ravi', 1), msg(3, 'ravi', 1 + GROUP_MS / 60_000 + 1), msg(4, 'me', 9), msg(5, 'me', 9), { ...msg(6, 'me', 10), kind: 'SYSTEM' }, msg(7, 'me', 10), msg(8, 'me', 24 * 60)];
  assert.deepEqual([...groupStarts(rows)].sort((a, b) => a - b), [1, 3, 4, 6, 7, 8]);
});

test('PACK-39 the "new messages" line goes above the first unread message of someone else, and counts them', () => {
  const rows = [msg(10, 'ravi', 0), msg(11, 'me', 1), msg(12, 'ravi', 2), msg(13, 'sita', 3), { ...msg(14, 'ravi', 4), kind: 'SYSTEM' }];
  assert.deepEqual(unreadStart(rows, 10), { id: 12, count: 2 });
  assert.deepEqual(unreadStart(rows, 13), { id: null, count: 0 });
  assert.deepEqual(unreadStart(rows, undefined), { id: 10, count: 3 });
});

test('PACK-39 older pages join the newest page in server order without duplicates; 5,000 messages merge quickly', () => {
  assert.deepEqual(mergePages([msg(3, 'a', 0), msg(1, 'a', 0)], [msg(3, 'a', 0), msg(4, 'a', 0)]).map((m) => m.id), [1, 3, 4]);
  const older = Array.from({ length: 4900 }, (_, i) => msg(i + 1, i % 3 ? 'ravi' : 'me', i));
  const latest = Array.from({ length: 100 }, (_, i) => msg(4901 + i, 'sita', 4900 + i));
  const t0 = performance.now();
  const all = mergePages(older, latest);
  const starts = groupStarts(all.slice(-150));
  const ms = performance.now() - t0;
  assert.equal(all.length, 5000);
  assert.ok(starts.size > 0);
  assert.ok(ms < 200, `merging and grouping 5,000 messages took ${ms.toFixed(1)} ms`);
});

test('PACK-39 the thread text is in the catalogue in English, Hindi and Telugu; the conversation uses the windowed thread only behind the flag', () => {
  for (const k of ['thread.showOlder', 'thread.jumpToLatest', 'thread.newMessages_one', 'thread.newMessages_other', 'chat.type.PROJECT', 'chat.view.RECORD', 'chat.mute.forever']) {
    for (const lang of ['en', 'hi', 'te']) assert.ok(CATALOGUE[lang].plat?.[k], `${lang}.plat.${k}`);
  }
  const chat = readFileSync(join(import.meta.dirname, '../src/client/platform/messages/Chat.jsx'), 'utf8');
  assert.match(chat, /useFlagOn\('ff\.msg\.pack39'\)/);
  assert.match(chat, /v39 && !around/);
  const sql = readFileSync(join(import.meta.dirname, '../migrations/20261228000467_msg_pack39.up.sql'), 'utf8');
  assert.match(sql, /'ff\.msg\.pack39'.*0, 0/s);
});
