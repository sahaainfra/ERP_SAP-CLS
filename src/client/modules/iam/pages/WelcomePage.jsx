import Truncate from '../../../platform/design/Truncate.jsx';
import '../iam.css';
import './WelcomePage.css';
import { ErrorState, Skeleton } from '../../../platform/feedback/states.jsx';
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
    <section className="iam-page welcome-page" aria-labelledby="page-title">
      <PageHeader id="page-title" title={<>{t('welcome.welcome')}{u?.displayName ? `, ${u.displayName}` : ''}</>} />
      {me.isPending && <Skeleton rows={1} label={t('welcome.loadingProfile')} />}
      {me.isError && <ErrorState title={t('welcome.profileUnavailable')} error={me.error} onRetry={() => me.refetch()} />}
      <div className="card" data-testid="welcome-card">
        <h2><Truncate lines={2} text={t('welcome.yourAccountIsReady')} /></h2>
        <p>{t('welcome.nobodyGetsAccessTo')}</p>
        <ol className="steps">
          <li>{t('welcome.yourAccountWasCreated')}</li>
          <li>{t('welcome.anAdministratorRaisesA')}</li>
          <li>{t('welcome.theApproversDecideIt')}</li>
        </ol>
        <p>{t('welcome.ifThisTakesLong')}</p>
        <ul className="welcome-account-links">
          <li><Link to="/account/profile">{t('welcome.completeYourProfile')}</Link> {t('welcome.photoSignatureAndLanguage')}</li>
          <li><Link to="/account/security">{t('welcome.securityAndSecondStep')}</Link></li>
        </ul>
      </div>
    </section>
  );
}
