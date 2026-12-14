import { useSyncExternalStore } from 'react';
import { applyAppearance, storedAppearance } from './appearance.js';

// The menu and Settings share the device's live size, including when storage is unavailable.
function subscribe(onChange) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-text-size'] });
  return () => observer.disconnect();
}

const currentSize = () => document.documentElement.dataset.textSize || storedAppearance().textSize;
const setSize = (textSize) => applyAppearance({ textSize });

export function useTextSize() {
  return [useSyncExternalStore(subscribe, currentSize), setSize];
}
