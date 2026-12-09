import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Field } from '../core/pages/ui.jsx';
import { useAct } from '../bd/cls.js';
import { Act, Related, Said, Why } from '../proc/proc-parts.jsx';
import { checkDecision } from './plant-checks.js';
import { pl } from './api.js';
import './plant-cls.css';

// P486-P490: the pieces the plant pages share, as the stores pages have them (inv-cls.jsx): related pages as 44 px tabs, what was found said in a summary linked to the field, a reason asked on the
// page (never a browser prompt), one action at a time with a working label; every action refreshes the plant queries and the lists. Statuses, compliance and approvals stay the server's.
export { Act, Related, Said, Why };
export { useAddress } from '../inv/inv-cls.jsx';

/** One action at a time (useAct on the plant queries) that also refreshes the lists after it went through. */
export function usePlantAct() {
  const act = useAct('plant'); const qc = useQueryClient();
  const run = async (...args) => { const r = await act.run(...args); if (r) qc.invalidateQueries({ queryKey: ['list'] }); return r; };
  return { ...act, run };
}

/** The approver's decision: approve (or `approveLabel`, e.g. accept), return or reject; a return or a rejection says why first. */
export function Decide({ t, act, taskId, testid, approveLabel = null }) {
  const [comment, setComment] = useState('');
  const go = (action) => {
    const found = checkDecision(action, comment);
    if (found.comment) { act.setError({ form: t('cls.fixFirst'), fields: { comment: t(`check.${found.comment}`) } }); return; }
    act.run(action, () => pl.decide(taskId, action, comment.trim() || null), t(`done.${action}`));
  };
  return (
    <section className="mdm-panel no-print pr-form" aria-labelledby={`${testid}-dh`} data-testid={`${testid}-decide`}>
      <h2 id={`${testid}-dh`}>{t('decision')}</h2>
      <Field label={t('comment')} name="comment" error={act.error}><textarea id={`${testid}-comment-i`} rows={2} value={comment} onChange={(e) => setComment(e.target.value)} maxLength={500} className="pl-wide" data-testid={`${testid}-comment`} /></Field>
      <div className="pr-actions pr-big">
        {['approve', 'return', 'reject'].map((a) => <button key={a} type="button" className={a === 'approve' ? 'btn btn-primary' : 'btn'} disabled={Boolean(act.busy)} aria-busy={act.busy === a} onClick={() => go(a)} data-testid={`${testid}-${a}`}>{act.busy === a ? t('cls.working') : a === 'approve' && approveLabel ? approveLabel : t(a)}</button>)}
      </div>
    </section>
  );
}

/** The tabs of a record or a page as 44 px links-in-place: `value` is the open one, kept in the address by the page. */
export function Tabs({ tabs, value, onChange, label, testid }) {
  return (
    <nav className="pr-actions pr-big no-print pl-tabs" aria-label={label} data-testid={`${testid}-tabs`}>
      {tabs.map(([k, text]) => <button key={k} type="button" className={`st-tab${value === k ? ' is-current' : ''}`} aria-current={value === k ? 'page' : undefined} onClick={() => onChange(k)} data-testid={`${testid}-${k}`}>{text}</button>)}
    </nav>
  );
}
