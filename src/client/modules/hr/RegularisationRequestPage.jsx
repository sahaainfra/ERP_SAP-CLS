import Truncate from '../../platform/design/Truncate.jsx';
import { Link, usePageTitle } from '../core/pages/ui.jsx';
import RequestForm from './RequestForm.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';
import './hr-pages.css';

// Regularisation Request (HR, part 07.06, FR-03): a person, or their supervisor for them, corrects the punches of a day (a missing in or out) and gives the reason. It goes to the supervisor or project manager, and to the HR manager when it is the
// fourth of the month. When it is approved the day is worked out again from the corrected times. Works on a phone: one column, large fields.
// P210: the form (RequestForm) says what is wrong in a summary at the top before anything is sent and keeps what was typed; withdrawing asks for the reason on the page; 44 px targets; the texts in en, hi and te.
export default function RegularisationRequestPage() {
  const t = useT('hr');
  usePageTitle(t('regularisationRequest.regularisationRequest'));
  return (
    <section aria-labelledby="rg-title" data-testid="regularisation" className="hr-cls hr-workspace">
      <PageHeader id="rg-title" title={t('regularisationRequest.regularisationRequest')} subtitle={t('regularisationRequest.forgotToPunchOr')} />
      <RequestForm kind="regularisation" testid="rg-form" />
      <p className="small hr-links"><Link to="/att/register"><Truncate text={t('regularisationRequest.monthlyAttendanceRegister')} /></Link> · <Link to="/att/overtime"><Truncate text={t('regularisationRequest.overtimeRequest')} /></Link></p>
    </section>
  );
}
