import Truncate from '../../platform/design/Truncate.jsx';
import { ActionBar } from '../../platform/forms/layout.jsx';
import { useEffect, useRef, useState } from 'react';
import { Field } from '../core/pages/ui.jsx';

// P241-P250: what a browser prompt asked before (a reason, a payment reference) asked on the page: the field is focused, a text shorter than `min` is said before anything is sent, what the server
// refuses is said in the panel and the text stays; the panel closes only when `onSend` says it went through. `onSend` resolves true on success.
/** @param {{ title: string, label: string, min?: number, short: string, go: string, working: string, close: string, busy: boolean, error?: string | null, onSend: (text: string) => Promise<boolean>, onClose: () => void, testid: string, multiline?: boolean, maxLength?: number }} props */
export default function ReasonPanel({ title, label, min = 5, short, go, working, close, busy, error, onSend, onClose, testid, multiline = true, maxLength = 500 }) {
  const [text, setText] = useState('');
  const [mine, setMine] = useState(null);
  const ref = useRef(null);
  useEffect(() => { ref.current?.focus(); }, []);
  const said = mine ?? error ?? null;
  const send = async (e) => {
    e.preventDefault();
    if (busy) return;
    if (text.trim().length < min) { setMine(short); ref.current?.focus(); return; }
    setMine(null);
    if (await onSend(text.trim())) { setText(''); onClose(); }
  };
  const Input = multiline ? 'textarea' : 'input';
  return (
    <form className="mdm-panel" noValidate aria-label={title} onSubmit={send} data-testid={`${testid}-form`}>
      <h3>{title}</h3>
      {said && <p className="field-error" role="alert" data-testid={`${testid}-error`}>{said}</p>}
      <Field label={label} name="reason" error={said ? { fields: { reason: said } } : null}>
        <Input id={`${testid}-input`} ref={ref} {...(multiline ? { rows: 2 } : {})} maxLength={maxLength} required value={text} onChange={(e) => setText(e.target.value)} data-testid={testid} />
      </Field>
      <ActionBar>
        <button type="button" className="btn" onClick={onClose} data-testid={`${testid}-close`}><Truncate text={close} /></button>
        <button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy} data-testid={`${testid}-go`}><Truncate text={busy ? working : go} /></button>
      </ActionBar>
    </form>
  );
}
