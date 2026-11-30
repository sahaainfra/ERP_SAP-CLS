import { Link, usePageTitle } from '../../core/pages/ui.jsx';
import { useMe } from '../api/index.js';
import PageHeader from '../../../platform/design/PageHeader.jsx';
import { useT } from '../../../platform/i18n/index.js';

/** What a person sees until a role is approved for them (the restricted onboarding state): a welcome, what is happening, and their profile. */
export default function WelcomePage() {
  const t = useT('iam');
  usePageTitle(t('welcome.welcome'));
  const me = useMe();
  const u = me.data;
  return (
    <section aria-labelledby="page-title">
      <PageHeader id="page-title" title={<>{t('welcome.welcome')}{u ? `, ${u.displayName}` : ''}</>} />
      <div className="card" data-testid="welcome-card">
        <h2>{t('welcome.yourAccountIsReady')}</h2>
        <p>{t('welcome.nobodyGetsAccessTo')}</p>
        <ol className="steps">
          <li>{t('welcome.yourAccountWasCreated')}</li>
          <li>{t('welcome.anAdministratorRaisesA')}</li>
          <li>{t('welcome.theApproversDecideIt')}</li>
        </ol>
        <p>{t('welcome.ifThisTakesLong')}</p>
        <p><Link to="/account/profile">{t('welcome.completeYourProfile')}</Link>{' '}{t('welcome.photoSignatureAndLanguage')}{' '}<Link to="/account/security">{t('welcome.securityAndSecondStep')}</Link></p>
      </div>
    </section>
  );
}
