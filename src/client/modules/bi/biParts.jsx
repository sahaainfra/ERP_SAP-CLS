import { useQueryClient } from '@tanstack/react-query';
import { useGlRunner } from '../fin/JournalsPage.jsx';

// Shared by the control tower, the executive alerts and the scenario builder (P716–P718): one action of a page with the shared runner (its
// progress, its error with the server's field messages, its note) and the BI queries refreshed after it worked; and the keyboard-reachable
// region a wide table scrolls in.
export { FormErrors, check } from '../fin/masterParts.jsx';
export { summary } from '../fin/pageParts.jsx';

export function useAct() {
  const cache = useQueryClient(); const r = useGlRunner();
  const go = async (fn, done) => { const x = await r.run(fn, done); if (x != null) await cache.invalidateQueries({ queryKey: ['bi'] }); return x; };
  const reload = () => { r.setError(null); return cache.invalidateQueries({ queryKey: ['bi'] }); };
  return { ...r, go, reload };
}

/** A table wider than the screen: a named region the keyboard can reach and scroll. */
export const Scroll = ({ label, children }) => <div className="table-scroll" role="region" aria-label={label} tabIndex={0}>{children}</div>;
