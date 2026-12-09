import { useState } from 'react';
import { Field, Link } from '../core/pages/ui.jsx';
import { ReasonPanel } from '../bd/cls.js';
import { Summary } from '../site/records-parts.jsx';
import { checkDecision } from './proc-checks.js';
import { pc } from './api.js';
import '../site/site-cls.css';
import './proc-cls.css';

// P411-P420: the pieces the procurement pages share. The related pages as 44 px tabs; what the page or the server found said in a summary whose lines move to the field, and what went through said in a
// status line; a reason asked on the page (never a browser prompt) that keeps the text when the server refuses; the approval decision with its comment checked first; every action one at a time with
// a working label (useAct). The approvals, statuses and figures stay the server's.

/** The related pages: each link a 44 px tab; `links` = [{ to, text, testid, show? }]. */
export function Related({ t, links, testid = 'proc-related' }) {
  const shown = links.filter((l) => l.show !== false);
  if (shown.length === 0) return null;
  return <nav className="no-print st-row-actions st-tabs" aria-label={t('cls.related')} data-testid={testid}>{shown.map((l) => <Link key={l.to} to={l.to} className="st-tab" data-testid={l.testid}>{l.text}</Link>)}</nav>;
}

/** What went wrong (a summary linked to the fields) and what went through (a status line). */
export function Said({ t, act, fieldOf = {}, fallback, testid }) {
  return (
    <>
      <Summary t={t} error={act.error} fieldOf={fieldOf} fallback={fallback} testid={`${testid}-error`} />
      {act.note && <p className="mdm-banner" role="status" data-testid={`${testid}-note`}>{act.note}</p>}
    </>
  );
}

/** The reason panel for the action being asked (`act.asking`), with its title from `titles[action]`; `send(action, reason)` resolves what the server returned or null. */
export function Why({ t, act, titles, send, testid, maxLength, done }) {
  if (!act.asking) return null;
  return (
    <ReasonPanel maxLength={maxLength} key={act.asking} title={titles[act.asking] ?? t('cls.why')} label={t('cls.reason')} min={5} short={t('check.reason5')} go={t('cls.send')} working={t('cls.working')} close={t('cls.close')}
      busy={Boolean(act.busy)} error={act.askError?.form ?? null} testid={testid} onClose={act.stop}
      onSend={async (text) => Boolean(await act.run(act.asking, () => send(act.asking, text), done?.[act.asking], act.setAskError))} />
  );
}

/** The approver's decision: approve (or `approveLabel`, e.g. certify), return or reject; a return or a rejection says why first. */
export function Decide({ t, act, taskId, testid, approveLabel = null }) {
  const [comment, setComment] = useState('');
  const go = (action) => {
    const found = checkDecision(action, comment);
    if (found.comment) { act.setError({ form: t('cls.fixFirst'), fields: { comment: t(`check.${found.comment}`) } }); return; }
    act.run(action, () => pc.decide(taskId, action, comment.trim() || null), t(`p.done.${action}`));
  };
  return (
    <section className="mdm-panel no-print pr-form" aria-labelledby={`${testid}-h`} data-testid={testid}>
      <h2 id={`${testid}-h`}>{t('p.decide')}</h2>
      <Field label={t('p.comment')} name="comment" error={act.error}><input id={`${testid}-comment-i`} value={comment} onChange={(e) => setComment(e.target.value)} maxLength={500} data-testid={`${testid.replace(/-decide$/, '')}-comment`} /></Field>
      <div className="pr-actions pr-big">
        {['approve', 'return', 'reject'].map((a) => <button key={a} type="button" className={a === 'approve' ? 'btn btn-primary' : 'btn'} disabled={Boolean(act.busy)} aria-busy={act.busy === a} onClick={() => go(a)} data-testid={`${testid.replace(/-decide$/, '')}-${a}`}>{act.busy === a ? t('cls.working') : a === 'approve' && approveLabel ? approveLabel : t(`p.${a}`)}</button>)}
      </div>
    </section>
  );
}

/** A button of the action row: its working label while it is on its way, never pressed twice. */
export function Act({ t, act, k, label, onClick, primary = false, testid }) {
  return <button type="button" className={primary ? 'btn btn-primary' : 'btn'} disabled={Boolean(act.busy)} aria-busy={act.busy === k} onClick={onClick} data-testid={testid}>{act.busy === k ? t('cls.working') : label}</button>;
}
