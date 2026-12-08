import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Field } from '../core/pages/ui.jsx';
import { useAct } from '../bd/cls.js';
import { Act, Related, Said, Why } from '../proc/proc-parts.jsx';
import { checkDecision } from './inv-checks.js';
import { iv } from './api.js';
import './inv-cls.css';

// P444-P450: the pieces the stores and stock pages share. The procurement pieces (related pages as 44 px tabs, what was found said in a summary linked to the field, a reason asked on the page,
// one action at a time with a working label) with the stores texts; every action refreshes the stock queries and the lists. The approvals, balances and values stay the server's.
export { Act, Related, Said, Why };

/** One action at a time (useAct on the stock queries) that also refreshes the lists after it went through. */
export function useInvAct() {
  const act = useAct('inv'); const qc = useQueryClient();
  const run = async (...args) => { const r = await act.run(...args); if (r) qc.invalidateQueries({ queryKey: ['list'] }); return r; };
  return { ...act, run };
}

/** The store manager's decision: approve (or `approveLabel`), return or reject; a return or a rejection says why first. */
export function Decide({ t, act, taskId, testid, approveLabel = null }) {
  const [comment, setComment] = useState('');
  const go = (action) => {
    const found = checkDecision(action, comment);
    if (found.comment) { act.setError({ form: t('cls.fixFirst'), fields: { comment: t(`check.${found.comment}`) } }); return; }
    act.run(action, () => iv.decide(taskId, action, comment.trim() || null), t(`done.${action}`));
  };
  return (
    <section className="mdm-panel no-print pr-form" aria-labelledby={`${testid}-h`} data-testid={`${testid}-decide`}>
      <h2 id={`${testid}-h`}>{t('decide')}</h2>
      <Field label={t('comment')} name="comment" error={act.error}><input id={`${testid}-comment-i`} value={comment} onChange={(e) => setComment(e.target.value)} maxLength={500} data-testid={`${testid}-comment`} /></Field>
      <div className="pr-actions pr-big">
        {['approve', 'return', 'reject'].map((a) => <button key={a} type="button" className={a === 'approve' ? 'btn btn-primary' : 'btn'} disabled={Boolean(act.busy)} aria-busy={act.busy === a} onClick={() => go(a)} data-testid={`${testid}-${a}`}>{act.busy === a ? t('cls.working') : a === 'approve' && approveLabel ? approveLabel : t(a)}</button>)}
      </div>
    </section>
  );
}

/** P461-P470: a report's parameters kept in the address (`keys` = { name: default }), so a reload or Back shows the same report. `set(name, value)` writes it in place (a default leaves the address). */
export function useAddress(keys) {
  const read = () => { const p = new URLSearchParams(window.location.search); return Object.fromEntries(Object.entries(keys).map(([k, d]) => [k, p.get(k) ?? d])); };
  const [v, setV] = useState(read);
  useEffect(() => { const back = () => setV(read()); window.addEventListener('popstate', back); return () => window.removeEventListener('popstate', back); }, []);
  const set = (k, value) => {
    const p = new URLSearchParams(window.location.search);
    if (value === keys[k] || value === '' || value == null) p.delete(k); else p.set(k, String(value));
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${p.toString() ? `?${p}` : ''}`);
    setV((x) => ({ ...x, [k]: value ?? keys[k] }));
  };
  return [v, set];
}
