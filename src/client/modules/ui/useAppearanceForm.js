import { useEffect, useState } from 'react';
import { routesFor } from '../../platform/shell/registry.js';
import { announceAppearance, applyAppearance, storedAppearance } from '../../platform/design/appearance.js';
import { errorInfo } from '../core/pages/ui.jsx';
import { usePreferences, useSavePreferences } from './api.js';
import { useFlagOn } from '../../platform/shell/api.js';

const savedForm = ({ theme, density, language, startPage }) => ({ theme, density, language, startPage: startPage ?? '' });

export function useAppearanceForm(session, savedMessage, enabled = true) {
  const prefs = usePreferences(enabled);
  const teluguOn = useFlagOn('ff.field.p16603');
  const save = useSavePreferences();
  const [form, setForm] = useState(null);
  // Device text size stays independent of server previews and cancellation.
  const [baseline] = useState(() => savedForm(storedAppearance()));
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');
  const p = prefs.data;
  useEffect(() => {
    if (p && !form) setForm(p.saved ? savedForm(p) : baseline);
  }, [p, form, baseline]);
  const pages = routesFor(session?.permissions).filter((r) => !r.onboardingOnly && r.menu !== false);
  const preview = (next) => { setForm(next); applyAppearance(next, { remember: false }); setNotice(''); };
  const dirty = form && p && (!p.saved || form.theme !== p.theme || form.density !== p.density || form.language !== p.language || (form.startPage || null) !== (p.startPage ?? null));

  const submit = async (e) => {
    e.preventDefault();
    setError(null);
    setNotice('');
    try {
      const out = await save.mutateAsync({ theme: form.theme, density: form.density, language: form.language, startPage: form.startPage || null, version: p.version });
      applyAppearance(out);
      announceAppearance({ theme: out.theme, density: out.density, language: out.language, fromServer: true });
      setNotice(savedMessage);
    } catch (err) { setError({ ...errorInfo(err), status: err?.status }); }
  };
  const cancel = () => {
    const back = p.saved ? savedForm(p) : baseline;
    preview(back);
    announceAppearance({ ...back, fromServer: true });
  };
  const reload = async () => {
    // Wait for the other device's version before replacing the preview.
    const latest = await prefs.refetch();
    if (latest.isError) return;
    const next = latest.data.saved ? savedForm(latest.data) : baseline;
    preview(next);
    announceAppearance({ ...next, fromServer: true });
    setError(null);
  };
  return { prefs, form, preview, setForm, pages, teluguOn, dirty, error, notice, save, submit, cancel, reload };
}
