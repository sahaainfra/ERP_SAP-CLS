import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { EmptyState } from '../../platform/feedback/states.jsx';
import { useT } from '../../platform/i18n/index.js';
import { useGlRunner } from '../fin/JournalsPage.jsx';

// Shared by the AI pages (P733–P736): one action of a page with the shared runner, the server's field messages put on the page's fields, a
// record that does not exist said as such, and a file made on the server with its progress and its outcome said on the page.
export { FormErrors, Tabs, check } from '../fin/masterParts.jsx';
export { summary } from '../fin/pageParts.jsx';
export { Scroll } from '../bi/biParts.jsx';

/** One action of the page: the shared runner (its progress and its error with the server's field messages) and the queries of `keys` refreshed after it worked. */
export function useAiAct(keys = ['ai']) {
  const cache = useQueryClient(); const r = useGlRunner();
  const refresh = () => Promise.all([keys].flat().map((k) => cache.invalidateQueries({ queryKey: [k] })));
  const go = async (fn) => { const x = await r.run(fn); if (x != null) await refresh(); return x; };
  const reload = () => { r.setError(null); return refresh(); };
  return { ...r, go, reload };
}

/** The server's field names put on the page's fields (its 400 details), so each message reaches its field. */
export const onFields = (error, map) => (error?.fields ? { ...error, fields: Object.fromEntries(Object.entries(error.fields).map(([k, v]) => [map[k] ?? k, v])) } : error);

/** A record of the address that does not exist (or that the person may not see): said in words, with the way back. */
export function Missing({ title, body, back, onBack }) {
  return <div data-testid="ai-missing"><EmptyState title={title} message={body} action={<button type="button" className="btn" onClick={onBack}>{back}</button>} /></div>;
}

/** A file made on the server: the button says it is working, then the page says it was saved or why it failed (never a pop-up). */
export function useExport() {
  const t = useT('ai'); const [busy, setBusy] = useState(false); const [outcome, setOutcome] = useState(null);
  const get = async (fn, done) => {
    setBusy(true); setOutcome(null);
    try { await fn(); setOutcome({ ok: true, text: done }); } catch (e) { setOutcome({ ok: false, text: t('x.failed', { why: e?.message ?? String(e) }) }); } finally { setBusy(false); }
  };
  return { busy, outcome, get };
}
export function ExportOutcome({ x, testid }) {
  if (!x.outcome) return null;
  return x.outcome.ok ? <p role="status" className="muted small" data-testid={testid}>{x.outcome.text}</p> : <p role="alert" className="field-error" data-testid={testid}>{x.outcome.text}</p>;
}
