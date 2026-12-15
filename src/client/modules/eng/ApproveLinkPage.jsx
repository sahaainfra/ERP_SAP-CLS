import { ActionBar } from '../../platform/forms/layout.jsx';
import Truncate from '../../platform/design/Truncate.jsx';
import './eng-pages.css';
import { useEffect, useRef, useState } from 'react';
import { confirmLink, decideLink, peekLink } from '../../platform/workflow/api.js';
import { formatDateTime, formatINR } from '../../platform/format.js';
import { Flags } from './Evidence.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';

// A failure that says nothing about the link: no answer, a server fault or too many attempts. The link may still be good.
const passing = (err) => !err?.status || err.status === 429 || err.status >= 500;
const REASON_MIN = 5;

// The page a secure approval link opens (part 04.03, FR-06, BR-03): outside the application shell and before anybody is signed in. It shows the document at a glance
// and two buttons. Above the threshold of the document type the person must be signed in as themselves; the page then asks them to do so and to open the link again.
// P761: the tab names the state; a lost connection is not called a used link and can be tried again; a link without its token is not sent
// to the server; the working button says so and keeps the focus; Reject moves to its reason, and a reason that is too short is named,
// marked and focused instead of the button staying grey; every answer takes the focus; the ways out are 44 px.
export default function ApproveLinkPage() {
  const t = useT('eng');
  const token = new URLSearchParams(window.location.search).get('t') ?? '';
  const [info, setInfo] = useState(null);
  const [state, setState] = useState(token ? 'loading' : 'gone');
  const [message, setMessage] = useState('');
  const [comment, setComment] = useState('');
  const [rejecting, setRejecting] = useState(false);
  const [acting, setActing] = useState(null); // 'approve' | 'reject' while it is sent
  const [reasonError, setReasonError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [decided, setDecided] = useState(null); // the decision made from this page
  const outcome = useRef(null);
  const field = useRef(null);
  const heading = useRef(null);

  const title = { gone: t('approveLink.titleGone'), done: decided === 'approve' ? t('approveLink.titleApproved') : t('approveLink.titleRejected'), unreachable: t('approveLink.titleUnreachable'), signin: t('approveLink.titleSignIn') }[state] || t('approveLink.approval');
  useEffect(() => { document.title = `${title} - ERP`; }, [title]);
  useEffect(() => {
    if (!token) return undefined; // nothing to ask the server about
    let live = true;
    peekLink(token)
      .then((d) => { if (!live) return; setInfo(d); setState('ready'); setMessage(''); if (attempt > 0) heading.current?.focus(); })
      .catch((e) => { if (!live) return; setState(passing(e) ? 'unreachable' : 'gone'); setMessage(passing(e) && e.status === 429 ? e.message : e.status === 410 ? e.message : ''); });
    return () => { live = false; };
  }, [token, attempt]);
  // every answer is read out once it is drawn: done, gone, unreachable, the request to sign in, or a refusal of the decision
  useEffect(() => { if (['done', 'gone', 'unreachable', 'signin'].includes(state) || (state === 'ready' && message)) outcome.current?.focus(); }, [state, message]);
  useEffect(() => { if (reasonError) field.current?.focus(); }, [reasonError]);

  const decide = async (action) => {
    if (acting) return; // one decision at a time: a second press while it works is ignored (the button keeps the focus, so it is not disabled)
    if (action === 'reject' && comment.trim().length < REASON_MIN) { setReasonError(''); requestAnimationFrame(() => setReasonError(t('approveLink.reasonTooShort', { n: REASON_MIN }))); return; }
    setActing(action); setState('busy'); setMessage(''); setReasonError('');
    try {
      if (info.reauthRequired) await confirmLink(token, { action, comment: comment || undefined });
      else await decideLink(token, { action, comment: comment || undefined });
      setDecided(action);
      setState('done');
      setMessage(action === 'approve' ? t('approveLink.approved') : t('approveLink.rejected'));
    } catch (e) {
      if (e.code === 'REAUTH_REQUIRED' || e.status === 401) { setState('signin'); setMessage(''); } else { setState(e.status === 410 ? 'gone' : 'ready'); setMessage(e.message); }
    } finally { setActing(null); }
  };
  const startRejecting = () => { if (acting) return; setRejecting(true); requestAnimationFrame(() => field.current?.focus()); };
  const working = (action) => ({ 'aria-disabled': acting ? true : undefined, 'aria-busy': acting === action || undefined });
  const toApprovals = <a className="btn mob-btn" href="/approvals"><Truncate text={t('approveLink.openMyApprovals')} /></a>;

  return (
    <main id="main" className="link-page eng-workspace" data-testid="approve-link">
      <PageHeader title={t('approveLink.approval')} titleProps={{ ref: heading, tabIndex: -1 }} />
      {state === 'loading' && <p role="status">{t('approveLink.checkingTheLink')}</p>}
      {state === 'gone' && (
        <div className="link-state">
          <p role="alert" className="error" data-testid="link-gone" tabIndex={-1} ref={outcome}>{message || t('approveLink.thisLinkHasExpired')}</p>
          <ActionBar>{toApprovals}</ActionBar>
        </div>
      )}
      {state === 'unreachable' && (
        <div className="link-state" data-testid="link-unreachable">
          <p role="alert" className="error" tabIndex={-1} ref={outcome}>{message || t('approveLink.unreachable')}</p>
          <ActionBar>
            <button type="button" className="btn btn-primary mob-btn" onClick={() => { setState('loading'); setAttempt((n) => n + 1); }}><Truncate text={t('approveLink.tryAgain')} /></button>
            {toApprovals}
          </ActionBar>
        </div>
      )}
      {state === 'done' && <p role="status" className="notice" data-testid="link-done" tabIndex={-1} ref={outcome}>{message}</p>}
      {state === 'signin' && (
        <div className="link-state">
          <p role="alert" className="error" data-testid="link-signin" tabIndex={-1} ref={outcome}>{t('approveLink.signInFirst')}</p>
          <ActionBar><a className="btn btn-primary mob-btn" href="/approvals"><Truncate text={t('approveLink.signIn')} /></a></ActionBar>
        </div>
      )}
      {info && ['ready', 'busy', 'signin'].includes(state) && (
        <>
          <p><strong>{info.docRef ?? info.title}</strong>: {info.docLabel}. {info.title}</p>
          <dl className="kv"><div><dt><Truncate text={t('approveLink.raisedBy')} lines={2} /></dt><dd>{info.submittedBy}</dd></div>{info.amount != null && <div><dt><Truncate text={t('approveLink.amount')} lines={2} /></dt><dd>{formatINR(info.amount)}</dd></div>}<div><dt><Truncate text={t('approveLink.step')} lines={2} /></dt><dd>{info.step}</dd></div><div><dt><Truncate text={t('approveLink.theLinkWorksUntil')} lines={2} /></dt><dd>{formatDateTime(info.expiresAt)}</dd></div></dl>
          <Flags flags={info.flags} />
          {info.reauthRequired && <p className="notice is-warning" role="note">{t('approveLink.theAmountIsHigh')}</p>}
          {message && state === 'ready' && <p role="alert" className="error" data-testid="link-refused" tabIndex={-1} ref={outcome}>{message}</p>}
          <label className="field"><span>{rejecting ? t('approveLink.whyAreYouRejecting') : t('approveLink.commentOptional')}</span>
            <textarea rows={3} value={comment} maxLength={1000} ref={field} onChange={(e) => { setComment(e.target.value); if (reasonError) setReasonError(''); }} aria-invalid={reasonError ? true : undefined} aria-describedby={reasonError ? 'link-reason-error' : undefined} />
            {reasonError && <span className="field-error" id="link-reason-error">{reasonError}</span>}
          </label>
          <ActionBar>
            <button type="button" className="btn btn-primary mob-btn" onClick={() => decide('approve')} {...working('approve')}><Truncate text={acting === 'approve' ? t('approveLink.approving') : t('approveLink.approve')} /></button>
            {!rejecting
              ? <button type="button" className="btn btn-danger mob-btn" onClick={startRejecting} aria-disabled={acting ? true : undefined}><Truncate text={t('approveLink.reject')} /></button>
              : <button type="button" className="btn btn-danger mob-btn" onClick={() => decide('reject')} {...working('reject')}><Truncate text={acting === 'reject' ? t('approveLink.rejecting') : t('approveLink.rejectNow')} /></button>}
          </ActionBar>
        </>
      )}
    </main>
  );
}
