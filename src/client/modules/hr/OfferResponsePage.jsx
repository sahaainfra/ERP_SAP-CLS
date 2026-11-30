import { useEffect, useState } from 'react';
import { recruit, rupees } from './api.js';
import PrejoiningForm from './PrejoiningForm.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';

// The offer, opened from the link the candidate received (part 07.02, FR-04, FR-05): no sign-in; the link is the proof. It shows the offer with the CTC breakup, takes the acceptance or the refusal, and after an
// acceptance the pre-joining details, which become the employee record. A link that has been used for a refusal, has lapsed or was replaced says so.
export default function OfferResponsePage() {
  const t = useT('hr');
  const token = new URLSearchParams(window.location.search).get('token') ?? '';
  const [info, setInfo] = useState(null);
  const [error, setError] = useState(null);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const load = async () => { try { setInfo(await recruit.link(token)); setError(null); } catch (e) { setError(e.message ?? 'This link is not valid any more.'); } };
  useEffect(() => { document.title = 'Your offer'; load(); }, []);
  const answer = async (action) => { setBusy(true); try { setInfo(await recruit.respond(token, { action, comment: comment || undefined })); setError(null); } catch (e) { setError(e.message); } finally { setBusy(false); } };
  return (
    <main style={{ maxWidth: '44rem', margin: '2rem auto', padding: '0 1rem' }} data-testid="offer-response">
      <PageHeader title={t('offerResponse.yourOffer')} />
      {error && <p className="field-error" role="alert" data-testid="or-error">{error}</p>}
      {!info && !error && <p>{t('offerResponse.loading')}</p>}
      {info && (
        <>
          <p>{info.company}</p>
          <p data-testid="or-summary">{t('offerResponse.dearWeOfferYou', { candidate: info.candidate ?? '' })}{' '}<strong>{info.designation}</strong>{info.grade ? ` (grade ${info.grade})` : ''}{t('offerResponse.joiningOn')}{' '}<strong>{info.dojProposed}</strong>{t('offerResponse.at')}{' '}<strong>{rupees(info.ctcAnnual)}</strong>{' '}{t('offerResponse.aYear')}</p>
          <div className="table-wrap"><table className="grid"><thead><tr><th>{t('offerResponse.component')}</th><th className="num">{t('offerResponse.monthly')}</th><th className="num">{t('offerResponse.yearly')}</th></tr></thead><tbody>{info.breakup.lines?.map((l) => <tr key={l.code}><th scope="row">{l.label}</th><td className="num">{rupees(l.monthly)}</td><td className="num">{rupees(l.annual)}</td></tr>)}</tbody></table></div>
          <p className="muted">{t('offerResponse.openUntilOffer', { validUntil: info.validUntil ?? '', docNo: info.docNo ?? '' })}.</p>
          {info.response === 'NONE' && info.canRespond && (
            <div>
              <label htmlFor="or-comment">{t('offerResponse.aNoteOptional')}</label>
              <textarea id="or-comment" rows="2" value={comment} onChange={(e) => setComment(e.target.value)} />
              <div className="actions"><button type="button" className="btn" disabled={busy} onClick={() => answer('DECLINE')} data-testid="or-decline">{t('offerResponse.decline')}</button><button type="button" className="btn btn-primary" disabled={busy} onClick={() => answer('ACCEPT')} data-testid="or-accept">{t('offerResponse.acceptTheOffer')}</button></div>
            </div>
          )}
          {info.response === 'EXPIRED' && <p role="status">{t('offerResponse.thisOfferHasLapsed')}</p>}
          {info.response === 'DECLINED' && <p role="status" data-testid="or-declined">{t('offerResponse.youDeclinedThisOffer')}</p>}
          {info.response === 'ACCEPTED' && <p className="mdm-banner" role="status" data-testid="or-accepted">{t('offerResponse.youAcceptedThisOffer')}</p>}
          {info.canFillDetails && (info.detailsDone ? <p role="status" data-testid="or-details-done">{t('offerResponse.yourJoiningDetailsAre')}</p> : <p>{t('offerResponse.pleaseGiveYourJoining')}</p>)}
          {info.canFillDetails && <PrejoiningForm initialName={info.candidate} doneNote="Your joining details were saved. Thank you." onSave={async (b) => { await recruit.linkDetails(token, b); await load(); }} />}
        </>
      )}
    </main>
  );
}
