import english from './locales/en/shell.js';

// The route registry and its inventories use the same English fallback. Keep
// existing literal labels intact and fail clearly on a missing catalogue key.
export function routeLabel(label) {
  if (!label.startsWith('shell.')) return label;
  const text = english[label.slice(6)];
  if (typeof text !== 'string' || !text) throw new Error(`Missing route label: ${label}`);
  return text;
}
