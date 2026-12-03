// PACK-40 (ff.msg.pack40): the outbox of the chat. A message is written here first, with a client id made once, and sent from here; a send that fails for want of a network stays
// with its id and is sent again (back-off, on `online`, on the real-time reconnect, or when the person presses Retry). The server keeps one message per (conversation, client id),
// so a send that reached the server but whose answer was lost is not doubled when it is sent again. A refusal from the server (4xx) is not retried: the person sees why.
// The queue survives a reload (localStorage, per person); nothing in it is trusted by the server, which checks membership and content on every send as before.
const KEY = (user) => `erp.msg.outbox.${user}`;
export const BACKOFF_MS = [2_000, 5_000, 15_000, 30_000, 60_000];

/** A queue over a storage (localStorage in the browser, a Map in the tests) and a sender `(convId, body) => Promise`. */
export function createOutbox({ user, storage, send, now = () => Date.now(), newId = () => globalThis.crypto.randomUUID().replace(/-/g, '') }) {
  const listeners = new Set();
  const read = () => { try { return JSON.parse(storage.getItem(KEY(user)) ?? '[]'); } catch { return []; } };
  let mem = null;
  const write = (items) => {
    try {
      if (items.length) storage.setItem(KEY(user), JSON.stringify(items));
      else storage.removeItem(KEY(user));
      mem = null;
    } catch {
      mem = items;
    }
    listeners.forEach((f) => f());
  };
  const all = () => mem ?? read();
  let flushing = null;
  // a send cut off by a reload or a closed tab is waiting again (its client id makes a second send harmless)
  if (all().some((i) => i.state === 'SENDING')) write(all().map((i) => (i.state === 'SENDING' ? { ...i, state: 'WAITING', nextAt: 0 } : i)));

  /** Put a message in the outbox and try to send it now. Resolves with the server's message, or null when it waits for a retry. */
  async function enqueue(convId, body) {
    const item = { clientId: newId(), convId, body: { ...body }, state: 'SENDING', attempts: 0, nextAt: 0, createdAt: new Date(now()).toISOString(), error: null };
    item.body.clientId = item.clientId;
    write([...all(), item]);
    return attempt(item.clientId);
  }
  async function attempt(clientId) {
    const item = all().find((i) => i.clientId === clientId);
    if (!item) return null;
    update(clientId, { state: 'SENDING' });
    try {
      const out = await send(item.convId, item.body);
      write(all().filter((i) => i.clientId !== clientId));
      return out;
    } catch (err) {
      const status = err?.status ?? 0;
      const attempts = item.attempts + 1;
      if (status >= 400 && status < 500 && status !== 408 && status !== 429) update(clientId, { state: 'REFUSED', attempts, error: err?.message ?? String(err) });
      else update(clientId, { state: 'WAITING', attempts, nextAt: now() + BACKOFF_MS[Math.min(attempts - 1, BACKOFF_MS.length - 1)], error: null });
      return null;
    }
  }
  function update(clientId, patch) { write(all().map((i) => (i.clientId === clientId ? { ...i, ...patch } : i))); }
  /** Send what waits (all of it when `force`, e.g. on reconnect; otherwise only what is due). Sends one after another, in the order written. */
  function flush({ force = false } = {}) {
    if (flushing) return flushing;
    const run = (async () => {
      await null; // never finish before `flushing` is set, or a flush with nothing due would block every later one
      for (const item of all()) if (item.state === 'WAITING' && (force || item.nextAt <= now())) await attempt(item.clientId);
    })();
    flushing = run.finally(() => { flushing = null; });
    return flushing;
  }
  return {
    enqueue, flush, retry: (clientId) => attempt(clientId),
    discard: (clientId) => write(all().filter((i) => i.clientId !== clientId)),
    pending: (convId) => all().filter((i) => convId == null || i.convId === convId),
    subscribe: (f) => { listeners.add(f); return () => listeners.delete(f); },
  };
}
