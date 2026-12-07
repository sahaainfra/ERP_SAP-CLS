import { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { errorInfo } from '../core/pages/ui.jsx';

// P281-P290: one action at a time on a page. `run(key, fn, done, onError)` sends once (a second press while one is on its way does nothing), says `done` when it went through, refreshes the queries under `root` and
// resolves what the server returned (true when it returned nothing) or null; `ask` asks a question first, never while an action is on its way; `reason` opens the reason panel for an action (`asking`).
export default function useAct(root) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(null); const ref = useRef(false);
  const [error, setError] = useState(null); const [note, setNote] = useState(null);
  const [asking, setAsking] = useState(null); const [askError, setAskError] = useState(null);
  const run = async (key, fn, done, onError = setError) => {
    if (ref.current) return null;
    ref.current = true; setBusy(key); setNote(null); if (onError === setError) setError(null);
    try { const r = await fn(); if (done) setNote(done); qc.invalidateQueries({ queryKey: [root] }); return r ?? true; } catch (e) { onError(errorInfo(e)); return null; } finally { ref.current = false; setBusy(null); }
  };
  const ask = (question) => !ref.current && window.confirm(question);
  const reason = (k) => { setAskError(null); setAsking(k); };
  const stop = () => { setAsking(null); setAskError(null); };
  return { busy, run, ask, error, setError, note, setNote, asking, reason, stop, askError, setAskError, busyRef: ref };
}
