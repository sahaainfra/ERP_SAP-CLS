import Truncate from '../../../platform/design/Truncate.jsx';
import { useEffect, useId, useRef, useState } from 'react';
import { useT } from '../../../platform/i18n/index.js';
import './AuditListFilters.css';

export default function AuditListFilters({ children }) {
  const t = useT('plat');
  const [phone, setPhone] = useState(() => window.matchMedia('(max-width: 767px)').matches);
  const sheet = useRef(null);
  const title = useId();
  useEffect(() => {
    const media = window.matchMedia('(max-width: 767px)');
    const resize = () => setPhone(media.matches);
    media.addEventListener('change', resize);
    return () => media.removeEventListener('change', resize);
  }, []);
  if (!phone) return children;
  return <>
    <button type="button" className="btn" aria-haspopup="dialog" onClick={() => sheet.current.showModal()}><Truncate text={t('listReport.filters')} /></button>
    <dialog className="dialog audit-filter-sheet" ref={sheet} aria-labelledby={title}>
      <h2 id={title}>{t('listReport.filters')}</h2>
      {children}
      <form method="dialog"><button className="btn btn-primary"><Truncate text={t('listReport.done')} /></button></form>
    </dialog>
  </>;
}
