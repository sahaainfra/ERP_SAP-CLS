import { useRef, useSyncExternalStore } from 'react';

const phoneFilters = window.matchMedia('(max-width: 47.9375em)');
const subscribePhone = (notify) => {
  phoneFilters.addEventListener('change', notify);
  return () => phoneFilters.removeEventListener('change', notify);
};

export default function ApprovalFilters({ label, done, children }) {
  const phone = useSyncExternalStore(subscribePhone, () => phoneFilters.matches);
  const sheet = useRef(null);
  const opener = useRef(null);
  return phone ? <>
    <button className="btn" type="button" ref={opener} aria-haspopup="dialog" onClick={() => sheet.current.showModal()}>{label}</button>
    <dialog className="dialog inbox-sheet" ref={sheet} onClose={() => opener.current?.focus()}
      onKeyDownCapture={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          sheet.current.close();
        }
      }}
      aria-label={label}>
      <h2>{label}</h2>
      {children}
      <button className="btn" type="button" onClick={() => sheet.current.close()}>{done}</button>
    </dialog>
  </> : children;
}
