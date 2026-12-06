import { useEffect, useRef } from 'react';
import { focusField } from './hrAddress.js';

// P179, P182, P183: the summary of what is wrong at the top of an HR form, each line a link that moves to its field (the look of the platform's ErrorSummary, with the form's own control ids,
// which the lookups of these forms already have). It takes focus when what it says changes, so a screen reader announces it.
/** @param {{ title: string, items: Array<[string, string, string]>, correlationId?: string, correlationLabel?: string, testid?: string }} props  items: [control id, label, message] */
export default function FormSummary({ title, items, correlationId, correlationLabel, testid = 'form-summary' }) {
  const ref = useRef(null);
  const said = title ? JSON.stringify([title, items, correlationId ?? '']) : '';
  useEffect(() => { if (said) ref.current?.focus(); }, [said]);
  if (!title) return null;
  return (
    <div className="ff-summary hr-summary" role="alert" tabIndex={-1} ref={ref} data-testid={testid}>
      <h2 className="ff-summary-title">{title}</h2>
      {items.length > 0 && <ul>{items.map(([id, label, msg]) => <li key={`${id}${label}`}><a href={`#${id}`} onClick={(e) => { e.preventDefault(); focusField(id); }}>{label}: {msg}</a></li>)}</ul>}
      {correlationId && <p className="muted small">{correlationLabel} <code>{correlationId}</code></p>}
    </div>
  );
}
