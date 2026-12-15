import Truncate from '../../platform/design/Truncate.jsx';
import { Link, usePageTitle } from '../core/pages/ui.jsx';
import RequestForm from './RequestForm.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';
import './hr-pages.css';

// Overtime Request (HR, part 07.06, FR-04): approval before the work or a claim after it. The register pays the overtime the punches show, up to the hours approved. Beyond 4 hours in a day or 50 hours in a month the project manager also approves;
// outside the policy the HR manager does too. Works on a phone: one column, large fields.
// P211: the requests made are a report (the month and status in the address, the count and the hours over the filtered set, the time read; RequestForm); 44 px targets; the texts in en, hi and te.
export default function OvertimeRequestPage() {
  const t = useT('hr');
  usePageTitle(t('overtimeRequest.overtimeRequest'));
  return (
    <section aria-labelledby="ot-title" data-testid="overtime" className="hr-cls hr-workspace">
      <PageHeader id="ot-title" title={t('overtimeRequest.overtimeRequest')} subtitle={t('overtimeRequest.askBeforeTheWork')} />
      <RequestForm kind="overtime" testid="ot-form" />
      <p className="small hr-links"><Link to="/att/register"><Truncate text={t('overtimeRequest.monthlyAttendanceRegister')} /></Link> · <Link to="/att/regularisation"><Truncate text={t('overtimeRequest.regularisationRequest')} /></Link></p>
    </section>
  );
}
