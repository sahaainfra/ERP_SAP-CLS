import { useEffect, useRef } from 'react';
import { APPEARANCE_EVENT, announceAppearance, applyAppearance } from '../../platform/design/appearance.js';
import { usePreferences, useSavePreferences } from './api.js';

/**
 * Keeps the screen and the person's saved preferences in step (part 03.01, FR-02, T-02). When the person is known, their saved
 * theme, density and language are applied (so a new device looks the way they chose); when they change one anywhere (the shell's
 * theme menu, the Appearance panel), it is saved. Draws nothing.
 */
export default function AppearanceSync() {
  const prefs = usePreferences();
  const { mutate: save } = useSavePreferences();
  // A slow initial read must not undo a choice the person has already made.
  // Keep just those fields until we can merge them with the saved preferences.
  const pending = useRef({});
  const saved = prefs.data;

  useEffect(() => {
    if (!saved || pending.current === null) return;
    const edits = pending.current;
    pending.current = null;
    if (saved.saved) {
      const look = { theme: saved.theme, density: saved.density, language: saved.language, ...edits };
      applyAppearance(look);
      announceAppearance({ ...look, fromServer: true });
    }
    if (Object.keys(edits).length) save(edits);
    // the page to open after signing in, when the person opened the application at its root
    if (saved.startPage && window.__erpOpenedAt === '/' && window.location.pathname !== saved.startPage) {
      window.history.pushState(null, '', saved.startPage);
      window.dispatchEvent(new PopStateEvent('popstate'));
    }
    window.__erpOpenedAt = null;
  }, [saved, save]);

  useEffect(() => {
    const onChange = (e) => {
      const d = e.detail ?? {};
      if (d.fromServer) return;
      const body = Object.fromEntries(['theme', 'density', 'language'].filter((k) => d[k]).map((k) => [k, d[k]]));
      if (!Object.keys(body).length) return;
      if (pending.current !== null) Object.assign(pending.current, body);
      else save(body);
    };
    window.addEventListener(APPEARANCE_EVENT, onChange);
    return () => window.removeEventListener(APPEARANCE_EVENT, onChange);
  }, [save]);
  return null;
}
