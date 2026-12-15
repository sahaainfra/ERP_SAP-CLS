import { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

// Only intercept the first touch on clipped text. A second tap still follows the enclosing link.
export default function Truncate({ text, lines = 1, as: Tag = 'span', className = '', ...props }) {
  const ref = useRef(null);
  const touch = useRef(false);
  const [full, setFull] = useState('');
  const [point, setPoint] = useState(null);
  useLayoutEffect(() => {
    const el = ref.current;
    const measure = () => {
      const clipped = el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1;
      setFull(clipped ? el.textContent.trim() : '');
    };
    const observer = new ResizeObserver(measure);
    // The initial notification also measures newly mounted text, without forcing synchronous layout in long menus.
    observer.observe(el);
    return () => observer.disconnect();
  }, [text, lines, Tag]);
  useLayoutEffect(() => {
    if (!point) return undefined;
    const close = (e) => { if (!ref.current?.contains(e.target)) setPoint(null); };
    const escape = (e) => { if (e.key === 'Escape') setPoint(null); };
    document.addEventListener('pointerdown', close, true);
    document.addEventListener('keydown', escape);
    window.addEventListener('scroll', close, true);
    return () => {
      document.removeEventListener('pointerdown', close, true);
      document.removeEventListener('keydown', escape);
      window.removeEventListener('scroll', close, true);
    };
  }, [point]);
  const reveal = (event) => {
    if (!touch.current || point || !event.detail) { setPoint(null); return; }
    event.preventDefault();
    event.stopPropagation();
    const rect = ref.current.getBoundingClientRect();
    setPoint({ left: rect.left + rect.width / 2, top: rect.bottom, above: rect.top > window.innerHeight / 2, bottom: window.innerHeight - rect.top });
  };
  return <>
    <Tag ref={ref} className={`t-clamp-${lines} ${className}`.trim()} {...props}
      {...(full && { title: props['aria-label'] ?? full, 'aria-label': props['aria-label'] ?? full, onPointerDown: (e) => { touch.current = e.pointerType !== 'mouse'; }, onClick: reveal })}>{text}</Tag>
    {point && full && createPortal(
      <span className="t-full" aria-hidden="true" style={{ '--tap-x': point.left + 'px', [point.above ? 'bottom' : 'top']: point.above ? point.bottom : point.top }}>{full}</span>,
      document.body)}
  </>;
}
