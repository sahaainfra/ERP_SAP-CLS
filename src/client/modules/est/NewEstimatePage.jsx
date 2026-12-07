import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import { LookupField } from '../../platform/forms/LookupField.jsx';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { dayIST, est } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { ErrorState, Skeleton } from '../../platform/feedback/states.jsx';
import AsOf from '../hr/AsOf.jsx';
import FormSummary from '../hr/FormSummary.jsx';
import useAct from '../hr/useAct.js';
import '../hr/hr-pages.css';
import { checkHeader } from './checks.js';

// New Estimate (part 09.01, FR-01): the header of the first version: for a registered tender or for a project, the basis date of the rates, the region (the state whose resource rates apply), and the percentages of HO overhead,
// contingency, escalation and GST on works contract. The items, indirects and risks follow on the estimate.
// P290: the header checked first (a tender or a project, a title of 3, the basis date today or earlier, a state code, the percentages from 0) in a summary linked to each field, what was typed kept; no registered tender said as such;
// one create at a time; the tenders read in India time; the list and tender links by right; 44 px targets.
const IDS = { tenderId: 'est-f-tender', projectId: 'est-project', title: 'est-f-title', basisDate: 'est-f-basis', region: 'est-f-region', hoOverheadPct: 'est-f-hoOverheadPct', contingencyPct: 'est-f-contingencyPct', escalationPct: 'est-f-escalationPct', gstPct: 'est-f-gstPct' };
const PCTS = [['hoOverheadPct', 'head.overhead'], ['contingencyPct', 'head.contingency'], ['escalationPct', 'head.escalation'], ['gstPct', 'head.gst']];
export default function NewEstimatePage() {
  const t = useT('est');
  usePageTitle(t('new.title'));
  const session = useSession();
  const perms = session.data?.permissions ?? [];
  const { busy, run, error, setError } = useAct('est');
  const params = new URLSearchParams(window.location.search);
  const [v, setV] = useState({ for: params.get('projectId') ? 'PROJECT' : 'TENDER', tenderId: params.get('tenderId') ?? '', projectId: params.get('projectId') ? Number(params.get('projectId')) : null, title: '', basisDate: dayIST(0), region: '', hoOverheadPct: '0', contingencyPct: '0', escalationPct: '0', gstPct: '18' });
  const tq = useQuery({ queryKey: ['est', 'tenders'], queryFn: est.tenders, retry: false });
  const set = (k, x) => setV({ ...v, [k]: x });
  const labels = { tenderId: t('new.tender'), projectId: t('new.project'), title: t('head.title'), basisDate: t('head.basisDate'), region: t('head.region'), ...Object.fromEntries(PCTS.map(([k, l]) => [k, t(l)])) };
  const save = async (e) => {
    e.preventDefault();
    const local = checkHeader(v, { today: dayIST(0) });
    if (Object.keys(local).length) { setError({ form: t('cls.fixFirst'), fields: Object.fromEntries(Object.entries(local).map(([k, m]) => [k, t(`check.${m}`)])) }); return; }
    const r = await run('create', () => est.create({ ...(v.for === 'TENDER' ? { tenderId: v.tenderId ? Number(v.tenderId) : null } : { projectId: v.projectId }), title: v.title.trim() || undefined, basisDate: v.basisDate, region: v.region.trim().toUpperCase() || null, hoOverheadPct: v.hoOverheadPct || '0', contingencyPct: v.contingencyPct || '0', escalationPct: v.escalationPct || '0', gstPct: v.gstPct || '0' }));
    if (r?.id) navigateTo(`/est/estimate?id=${r.id}`, { force: true });
  };
  const tenders = tq.data?.data ?? [];
  const noTenders = v.for === 'TENDER' && tq.isSuccess && tenders.length === 0;
  return (
    <section aria-labelledby="est-new-h" data-testid="estimate-new" className="hr-cls bd-pages">
      <PageHeader id="est-new-h" title={t('new.title')} />
      {tq.isLoading && <Skeleton label={t('new.loadingTenders')} rows={2} />}{tq.isError && tq.error?.status !== 403 && <ErrorState error={tq.error} onRetry={tq.refetch} />}
      {tq.isSuccess && <AsOf query={tq} t={t} testid="est-new-asof" />}
      <form className="mdm-panel mdm-fields" noValidate onSubmit={save} aria-label={t('new.title')} data-testid="est-new-form">
        <div className="hr-full"><FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [IDS[k] ?? IDS.tenderId, labels[k] ?? k, m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="est-error" /></div>
        <fieldset className="hr-full"><legend>{t('new.for')}</legend>
          <label><input type="radio" name="for" checked={v.for === 'TENDER'} onChange={() => set('for', 'TENDER')} data-testid="est-for-tender" /> {t('new.tender')}</label>{' '}
          <label><input type="radio" name="for" checked={v.for === 'PROJECT'} onChange={() => set('for', 'PROJECT')} data-testid="est-for-project" /> {t('new.project')}</label>
        </fieldset>
        {v.for === 'TENDER'
          ? <Field label={t('new.tender')} name="tenderId" error={error} hint={noTenders ? undefined : t('new.tenderHint')}><select id={IDS.tenderId} value={v.tenderId} onChange={(e) => set('tenderId', e.target.value)} required data-testid="est-tender"><option value="">–</option>{tenders.map((x) => <option key={x.id} value={x.id}>{x.docNo} · {x.nameOfWork}</option>)}</select></Field>
          : <LookupField id={IDS.projectId} label={t('new.project')} lookup="iam/projects" value={v.projectId} onChange={(x) => set('projectId', x)} required error={error?.fields?.projectId} />}
        {noTenders && <p className="muted hr-full" role="status" data-testid="est-no-tenders">{t('new.noTenders')}</p>}
        <Field label={t('head.title')} name="title" error={error} hint={t('new.titleHint')}><input id={IDS.title} value={v.title} maxLength={200} onChange={(e) => set('title', e.target.value)} data-testid="est-title" /></Field>
        <Field label={t('head.basisDate')} name="basisDate" error={error}><input id={IDS.basisDate} type="date" value={v.basisDate} onChange={(e) => set('basisDate', e.target.value)} required data-testid="est-basis" /></Field>
        <Field label={t('head.region')} name="region" error={error} hint={t('head.regionHint')}><input id={IDS.region} value={v.region} maxLength={10} autoCapitalize="characters" onChange={(e) => set('region', e.target.value)} data-testid="est-region" /></Field>
        {PCTS.map(([k, l]) => <Field key={k} label={t(l)} name={k} error={error}><input id={IDS[k]} type="number" min="0" step="0.01" inputMode="decimal" value={v[k]} onChange={(e) => set(k, e.target.value)} data-testid={`est-${k}`} /></Field>)}
        <div className="actions hr-full"><button type="button" className="btn" disabled={Boolean(busy)} onClick={() => navigateTo('/est/estimates')} data-testid="est-close">{t('act.close')}</button><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'create'} data-testid="est-create">{busy === 'create' ? t('cls.working') : t('new.create')}</button></div>
      </form>
      <p className="small hr-links" data-testid="est-new-links"><Link to="/est/estimates">{t('list.title')}</Link>{perms.includes('bd.tender.view') && <> · <Link to="/bd/tenders">{t('list.tenders')}</Link></>}</p>
    </section>
  );
}
