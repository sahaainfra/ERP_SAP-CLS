import { useLayoutEffect, useRef } from 'react';

// Native modal behaviour keeps focus inside the open surface and restores the opener.
export default function PhoneDialog({ open, onClose, returnFocus, label, className, children }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!open) return undefined;
    const opener = returnFocus.current;
    dialog.showModal();
    dialog.querySelector('a[aria-current="page"]')?.focus();
    return () => {
      dialog.close();
      opener?.focus({ preventScroll: true });
    };
  }, [open, returnFocus]);
  return (
    <dialog ref={ref} aria-label={label} className={className}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onClick={(e) => { if (e.target === ref.current) onClose(); }}>
      {children}
    </dialog>
  );
}
