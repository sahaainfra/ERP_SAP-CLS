import { Link, usePageTitle } from '../core/pages/ui.jsx';
import RequestForm from './RequestForm.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';

// Overtime Request (HR, part 07.06, FR-04): approval before the work or a claim after it. The register pays the overtime the punches show, up to the hours approved. Beyond 4 hours in a day or 50 hours in a month the project manager also approves;
// outside the policy the HR manager does too. Works on a phone: one column, large fields.
export default function OvertimeRequestPage() {
  const t = useT('hr');
  usePageTitle(t('overtimeRequest.overtimeRequest'));
  return (
    <section aria-labelledby="ot-title" data-testid="overtime">
      <PageHeader id="ot-title" title={t('overtimeRequest.overtimeRequest')} subtitle={t('overtimeRequest.askBeforeTheWork')} />
      <RequestForm kind="overtime" testid="ot-form" />
      <p className="small"><Link to="/att/register">{t('overtimeRequest.monthlyAttendanceRegister')}</Link> · <Link to="/att/regularisation">{t('overtimeRequest.regularisationRequest')}</Link></p>
    </section>
  );
}
