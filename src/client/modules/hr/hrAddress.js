import { useEffect, useState } from 'react';

// P176-P185: what the employee master and recruitment pages keep in the address, and the time a record was read (India time).

/** Writes `key=value` into the address without a new history entry ('' or the default removes it); the page's other parameters stay. */
export function writeParam(key, value, fallback = '') {
  const p = new URLSearchParams(window.location.search);
  if (!value || value === fallback) p.delete(key); else p.set(key, value);
  const url = `${window.location.pathname}${p.toString() ? `?${p}` : ''}`;
  if (url !== `${window.location.pathname}${window.location.search}`) window.history.replaceState(window.history.state, '', url);
}

/** The tab of an object page, in the address as `tab=` (a reload, a shared link and Back from another page open the same tab). A tab the person may not see falls back to the first. */
export function useAddressTab(fallback) {
  const [tab, setTab0] = useState(() => new URLSearchParams(window.location.search).get('tab') ?? fallback);
  useEffect(() => { const back = () => setTab0(new URLSearchParams(window.location.search).get('tab') ?? fallback); window.addEventListener('popstate', back); return () => window.removeEventListener('popstate', back); }, [fallback]);
  const setTab = (k) => { setTab0(k); writeParam('tab', k, fallback); };
  return [tab, setTab];
}
/** The tab to show: the chosen one if the person may see it, else the first. */
export const shownTab = (tab, tabs) => (tabs.some(([k]) => k === tab) ? tab : tabs[0][0]);

/** "dd-Mon-yyyy" and "HH:MM" of a moment in India time, for "Read on … at …". */
export const readAt = (ms) => {
  const d = new Date(ms);
  return {
    at: d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }).replace(/ /g, '-'),
    time: d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Kolkata' }),
  };
};

/** The ids a form summary moves to: the control itself, else the first input, select or textarea inside the element with that id. */
export function focusField(id) {
  const el = document.getElementById(id);
  const target = el && ['INPUT', 'SELECT', 'TEXTAREA', 'BUTTON'].includes(el.tagName) ? el : el?.querySelector('input, select, textarea, button');
  target?.scrollIntoView({ block: 'center' });
  target?.focus();
}

/** "dd-Mon-yyyy HH:MM" in India time of a stored moment (an ISO time, or SQLite's "yyyy-mm-dd hh:mm:ss" in UTC). */
export const whenIST = (at) => {
  const s = String(at ?? '');
  const ms = Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s : `${s.replace(' ', 'T')}Z`);
  if (Number.isNaN(ms)) return s;
  const r = readAt(ms);
  return `${r.at} ${r.time}`;
};
