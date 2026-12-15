import Truncate from '../../platform/design/Truncate.jsx';
import { useRef, useSyncExternalStore } from 'react';

const phoneFilters = window.matchMedia('(width < 600px)');
const subscribePhone = (notify) => {
  phoneFilters.addEventListener('change', notify);
  return () => phoneFilters.removeEventListener('change', notify);
};

export default function ApprovalFilters({ label, done, children }) {
  const phone = useSyncExternalStore(subscribePhone, () => phoneFilters.matches);
  const sheet = useRef(null);
  const opener = useRef(null);
  return phone ? <>
    <button className="btn" type="button" ref={opener} aria-haspopup="dialog" onClick={() => sheet.current.showModal()}><Truncate text={label} /></button>
    <dialog className="dialog inbox-sheet" ref={sheet} onClose={() => opener.current?.focus()}
      onKeyDownCapture={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          sheet.current.close();
        }
      }}
      aria-label={label}>
      <h2><Truncate text={label} lines={2} /></h2>
      {children}
      <button className="btn" type="button" onClick={() => sheet.current.close()}><Truncate text={done} /></button>
    </dialog>
  </> : children;
}
