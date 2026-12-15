import { useMemo } from 'react';
import { useT } from '../../platform/i18n/index.js';

// Preserve the codes, badge tones and ordering used by the form controls.
// The display text changes with the active language and company overrides.
export function useEngLabels(choices) {
  const t = useT('eng');
  return useMemo(() => {
    const pair = ([code, key]) => [code, t(key)];
    if (Array.isArray(choices)) return choices.map(pair);
    return Object.fromEntries(Object.entries(choices).map(([code, value]) =>
      [code, Array.isArray(value) ? pair(value) : t(value)]));
  }, [choices, t]);
}
