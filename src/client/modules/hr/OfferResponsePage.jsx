import { useEffect, useRef, useState } from 'react';
import { recruit, rupees } from './api.js';
import PrejoiningForm from './PrejoiningForm.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { formatDate } from '../../platform/format.js';
import { useT } from '../../platform/i18n/index.js';

// A failure that says nothing about the offer: no answer, a server fault or too many attempts. The link may still be good.
const passing = (err) => !err?.status || err.status === 429 || err.status >= 500;

// The offer, opened from the link the candidate received (part 07.02, FR-04, FR-05): no sign-in; the link is the proof. It shows the offer with the CTC breakup, takes the acceptance or the refusal, and after an
// acceptance the pre-joining details, which become the employee record. A link that has been used for a refusal, has lapsed or was replaced says so.
// P760: the tab names the state; a lost connection is not called an invalid link and can be tried again; a link without its token is not
// sent to the server; the working button says so and keeps the focus; the answer takes the focus; a refusal of the answer is shown by the
// buttons and the offer is read again when it was answered or lapsed meanwhile; dates are written the Indian way.
export default function OfferResponsePage() {
  const t = useT('hr');
  const token = new URLSearchParams(window.location.search).get('token') ?? '';
  const [info, setInfo] = useState(null);
  const [error, setError] = useState(token ? null : t('offerResponse.incomplete'));
  const [down, setDown] = useState(null);
  const [failed, setFailed] = useState(null); // the answer could not be recorded
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(null); // 'ACCEPT' | 'DECLINE' while it is sent
  const outcome = useRef(null);
  const problem = useRef(null);
  const heading = useRef(null);

  const load = async ({ focus = false } = {}) => {
    try {
      setInfo(await recruit.link(token)); setError(null); setDown(null);
      if (focus) heading.current?.focus();
    } catch (e) {
      if (passing(e)) setDown(e);
      else setError(e.message ?? t('offerResponse.notValid'));
    }
  };
  useEffect(() => { if (token) load(); }, []);

  const title = down && !info ? t('offerResponse.titleUnreachable') : error && !info ? t('offerResponse.titleGone') : t('offerResponse.yourOffer');
  useEffect(() => { document.title = `${title} - ERP`; }, [title]);
  // a load that failed is read out when it is drawn
  useEffect(() => { if ((error || down) && !info) problem.current?.focus(); }, [error, down, info]);

  const answer = async (action) => {
    if (busy) return; // one answer at a time: a second press while it works is ignored (the button keeps the focus, so it is not disabled)
    setBusy(action); setFailed(null);
    try {
      setInfo(await recruit.respond(token, { action, comment: comment || undefined }));
      requestAnimationFrame(() => outcome.current?.focus());
    } catch (e) {
      setFailed(e);
      // answered elsewhere or lapsed meanwhile: the offer is read again, so the page shows what holds now
      if (e.status === 409 || e.status === 410) await load();
      requestAnimationFrame(() => document.getElementById('or-answer-error')?.focus());
    } finally { setBusy(null); }
  };
  const working = (action) => ({ 'aria-disabled': busy ? true : undefined, 'aria-busy': busy === action || undefined });

  return (
    <main id="main" className="link-page offer-page" data-testid="offer-response">
      <PageHeader title={t('offerResponse.yourOffer')} titleProps={{ ref: heading, tabIndex: -1 }} />
      {error && !info && <p className="field-error" role="alert" data-testid="or-error" tabIndex={-1} ref={problem}>{error}</p>}
      {down && !info && (
        <div className="link-state" data-testid="or-unreachable">
          <p className="field-error" role="alert" tabIndex={-1} ref={problem}>{down.status === 429 ? down.message : t('offerResponse.unreachable')}</p>
          <div className="mob-actions"><button type="button" className="btn btn-primary mob-btn" onClick={() => { setDown(null); load({ focus: true }); }}>{t('offerResponse.tryAgain')}</button></div>
        </div>
      )}
      {!info && !error && !down && <p role="status">{t('offerResponse.loading')}</p>}
      {info && (
        <>
          <p>{info.company}</p>
          <p data-testid="or-summary">{t('offerResponse.dearWeOfferYou', { candidate: info.candidate ?? '' })}{' '}<strong>{info.designation}</strong>{info.grade ? ` ${t('offerResponse.grade', { grade: info.grade })}` : ''}{t('offerResponse.joiningOn')}{' '}<strong>{formatDate(info.dojProposed)}</strong>{t('offerResponse.at')}{' '}<strong>{rupees(info.ctcAnnual)}</strong>{' '}{t('offerResponse.aYear')}</p>
          <div className="table-wrap"><table className="grid"><caption className="sr-only">{t('offerResponse.breakup')}</caption><thead><tr><th scope="col">{t('offerResponse.component')}</th><th scope="col" className="num">{t('offerResponse.monthly')}</th><th scope="col" className="num">{t('offerResponse.yearly')}</th></tr></thead><tbody>{info.breakup.lines?.map((l) => <tr key={l.code}><th scope="row">{l.label}</th><td className="num">{rupees(l.monthly)}</td><td className="num">{rupees(l.annual)}</td></tr>)}</tbody></table></div>
          <p className="muted">{t('offerResponse.openUntilOffer', { validUntil: info.validUntil ? formatDate(info.validUntil) : '', docNo: info.docNo ?? '' })}.</p>
          {info.response === 'NONE' && info.canRespond && (
            <div>
              <label className="field" htmlFor="or-comment"><span>{t('offerResponse.aNoteOptional')}</span>
                <textarea id="or-comment" rows="2" value={comment} onChange={(e) => setComment(e.target.value)} /></label>
              {failed && <p className="field-error" role="alert" id="or-answer-error" data-testid="or-answer-error" tabIndex={-1}>{failed.message}</p>}
              <div className="actions mob-actions">
                <button type="button" className="btn mob-btn" onClick={() => answer('DECLINE')} data-testid="or-decline" {...working('DECLINE')}>{busy === 'DECLINE' ? t('offerResponse.declining') : t('offerResponse.decline')}</button>
                <button type="button" className="btn btn-primary mob-btn" onClick={() => answer('ACCEPT')} data-testid="or-accept" {...working('ACCEPT')}>{busy === 'ACCEPT' ? t('offerResponse.accepting') : t('offerResponse.acceptTheOffer')}</button>
              </div>
            </div>
          )}
          {failed && !(info.response === 'NONE' && info.canRespond) && <p className="field-error" role="alert" id="or-answer-error" tabIndex={-1}>{failed.message}</p>}
          {info.response === 'EXPIRED' && <p role="status" tabIndex={-1} ref={outcome}>{t('offerResponse.thisOfferHasLapsed')}</p>}
          {info.response === 'DECLINED' && <p role="status" data-testid="or-declined" tabIndex={-1} ref={outcome}>{t('offerResponse.youDeclinedThisOffer')}</p>}
          {info.response === 'ACCEPTED' && <p className="mdm-banner" role="status" data-testid="or-accepted" tabIndex={-1} ref={outcome}>{t('offerResponse.youAcceptedThisOffer')}</p>}
          {info.canFillDetails && (info.detailsDone ? <p role="status" data-testid="or-details-done">{t('offerResponse.yourJoiningDetailsAre')}</p> : <p>{t('offerResponse.pleaseGiveYourJoining')}</p>)}
          {info.canFillDetails && <PrejoiningForm initialName={info.candidate} doneNote={t('offerResponse.detailsSaved')} onSave={async (b) => { await recruit.linkDetails(token, b); await load(); }} />}
        </>
      )}
    </main>
  );
}
