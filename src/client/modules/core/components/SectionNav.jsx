import { useEffect, useRef, useState } from 'react';
import { useT } from '../../../platform/i18n/index.js';
import Truncate from '../../../platform/design/Truncate.jsx';
import './section-nav.css';

// Some controls (e.g. provider settings) add or remove whole fieldsets. Read their
// actual legends so navigation follows both the selected provider and the language.
export default function SectionNav() {
  const t = useT('core');
  const nav = useRef(null);
  const [sections, setSections] = useState([]);
  useEffect(() => {
    const form = nav.current.closest('form');
    const read = () => {
      const next = Array.from(form.querySelectorAll(':scope > fieldset > legend, :scope > .connector-draft > fieldset > legend, :scope > h2'),
        node => ({ node, label: node.textContent.trim() }));
      setSections(prev => prev.length === next.length && next.every(({ node, label }, i) =>
        node === prev[i].node && label === prev[i].label) ? prev : next);
    };
    read();
    const observer = new MutationObserver(read);
    observer.observe(form, { childList: true, characterData: true, subtree: true });
    return () => observer.disconnect();
  }, []);
  function jump(node) {
    node.tabIndex = -1;
    node.focus({ preventScroll: true });
    node.scrollIntoView({ block: 'start' });
  }
  return <nav ref={nav} className="setup-sections" aria-label={t('ui.sections')} hidden={sections.length < 2}>
    {sections.map(({ node, label }) => <button key={label} type="button" className="btn" onClick={() => jump(node)}>
      <Truncate text={label} />
    </button>)}
  </nav>;
}
