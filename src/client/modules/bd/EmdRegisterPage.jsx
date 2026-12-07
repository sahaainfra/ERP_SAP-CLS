import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import { Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { aw, inr, inrShort } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { AsOf } from './cls.js';

// EMD & Fee Register (business development, part 08.03, FR-02, BR-02): every EMD and tender fee with its mode, amount, instrument validity, the approval of the request and the refund, with the days since the result; above the list the refunds due by age.
// P281: the list's search, sort, page and filters are in the address (Back from a record returns to the same rows); the ageing read in India time with each figure's exact amount; the bucket over 90 days said in words, not by colour alone;
// the links under the list only to pages the person may open; 44 px targets.
export default function EmdRegisterPage() {
  const t = useT('bd');
  usePageTitle(t('emd.register'));
  const session = useSession();
  const perms = session.data?.permissions ?? [];
  const q = useQuery({ queryKey: ['bd', 'emd-ageing'], queryFn: aw.ageing, retry: false });
  const fig = (n, amount) => <span title={inr(amount)}>{n} · {inrShort(amount)}</span>;
  const links = [['bd.tender.view', '/bd/tenders', t('tenders.title')], ['bd.award.view', '/bd/awards', t('aw.list')]].filter(([p]) => perms.includes(p));
  return (
    <section aria-labelledby="emdr-title" data-testid="emd-register" className="hr-cls bd-pages">
      <PageHeader id="emdr-title" title={t('emd.register')} />
      {q.data && (<>
        <dl className="op-figures" data-testid="emd-ageing">
          <div><dt>{t('emd.held')}</dt><dd data-testid="emd-held" data-count={q.data.held.count}>{fig(q.data.held.count, q.data.held.amount)}</dd></div>
          <div><dt>{t('emd.due')}</dt><dd data-testid="emd-due" data-count={q.data.due.count}>{fig(q.data.due.count, q.data.due.amount)}</dd></div>
          {q.data.buckets.map((b) => <div key={b.bucket}><dt>{t('emd.bucket', { b: b.bucket })}</dt><dd data-testid={`emd-bucket-${b.bucket}`} data-count={b.count} className={b.bucket === '90+' && b.count ? 'field-error' : ''}>{fig(b.count, b.amount)}{b.bucket === '90+' && b.count ? <span className="small"> · {t('emd.overdue')}</span> : null}</dd></div>)}
        </dl>
        <AsOf query={q} t={t} testid="emd-asof" />
      </>)}
      <ListReport listCode="bd.emd" endpoint="/bd/emd" title={t('emd.register')} session={session.data} address rowHref={(r) => `/bd/emd/record?id=${r.id}`} onOpen={(r) => navigateTo(`/bd/emd/record?id=${r.id}`)} cardFields={['docNo', 'nameOfWork', 'amount', 'refund']} statusKey="refund" empty={{ title: t('emd.emptyTitle'), text: t('emd.emptyText') }} />
      {links.length > 0 && <p className="small hr-links" data-testid="emd-links">{links.map(([, to, label], i) => <span key={to}>{i > 0 && ' · '}<Link to={to}>{label}</Link></span>)}</p>}
    </section>
  );
}
